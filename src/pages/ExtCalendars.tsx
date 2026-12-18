import { useEffect, useState } from 'react';
import { Field, Modal, pickFile, useToast } from '../components';
import { db, saveSettings, useSettings } from '../db';
import { Icon } from '../icons';
import { todayISO, uid } from '../lib/dates';
import { EXT_COLORS, extPrefix, googleToEvents, normalizeCalUrl, parseIcsFeed, syncWindow, type ExtCalendar, type ExtKind } from '../lib/extcal';
import { fetchGoogleEvents, googleClientId, googleSignOut, googleToken, hasGoogleSession, listGoogleCalendars, type GoogleCalendarInfo } from '../lib/googleCal';
import { DEFAULT_SETTINGS, type CalendarEvent } from '../lib/types';

const KIND_LABEL: Record<ExtKind, string> = { google: 'Google Kalender', 'ics-url': 'Kalender-Abo (Link)', 'ics-file': 'ICS-Datei' };
const AUTO_MIN = 30;

async function currentCals(): Promise<ExtCalendar[]> {
  return (await db.settings.get('main'))?.extCalendars ?? [];
}
async function patchCal(id: string, patch: Partial<ExtCalendar>) {
  await saveSettings({ extCalendars: (await currentCals()).map((c) => (c.id === id ? { ...c, ...patch } : c)) });
}
async function replaceEvents(calId: string, events: CalendarEvent[]) {
  await db.transaction('rw', db.events, async () => {
    const old = await db.events.where('id').startsWith(extPrefix(calId)).primaryKeys();
    await db.events.bulkDelete(old);
    await db.events.bulkPut(events);
  });
}

/** Termine eines Kalenders neu holen und ersetzen. interactive: Google darf das Anmeldefenster zeigen (nur nach Klick). */
export async function syncExtCalendar(cal: ExtCalendar, opt: { interactive: boolean; fileText?: string }): Promise<number> {
  const { from, to } = syncWindow(todayISO());
  try {
    let events: CalendarEvent[];
    if (cal.kind === 'google') {
      const s = await db.settings.get('main');
      const token = await googleToken(googleClientId(s?.googleClientId), opt.interactive);
      events = googleToEvents(await fetchGoogleEvents(token, cal.googleId!, from, to), cal.id);
    } else if (cal.kind === 'ics-url') {
      let text: string;
      try {
        const r = await fetch(cal.url!, { cache: 'no-store' });
        if (!r.ok) throw new Error(`Der Kalender antwortet nicht (${r.status}). Link prüfen.`);
        text = await r.text();
      } catch (e) {
        if (e instanceof TypeError) throw new Error('Dieser Anbieter erlaubt den direkten Abruf aus einer Web-App nicht. Nutze stattdessen „Google Kalender“ oder lade die ICS-Datei herunter und füge sie als „ICS-Datei“ hinzu.');
        throw e;
      }
      if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('Unter diesem Link liegt kein Kalender (ICS).');
      events = parseIcsFeed(text, cal.id, from, to);
    } else {
      if (!opt.fileText) throw new Error('Bitte die ICS-Datei erneut auswählen.');
      events = parseIcsFeed(opt.fileText, cal.id, from, to);
    }
    await replaceEvents(cal.id, events);
    await patchCal(cal.id, { lastSync: new Date().toISOString(), error: undefined });
    return events.length;
  } catch (e) {
    await patchCal(cal.id, { error: (e as Error).message });
    throw e;
  }
}

let autoRunning = false;
/** Beim Öffnen: Abos und Google (wenn in dieser Sitzung schon verbunden) still abgleichen, höchstens alle 30 Minuten */
export function useExtAutoSync() {
  const s = useSettings();
  const cals = s.extCalendars ?? [];
  const key = cals.map((c) => `${c.id}:${c.on}:${c.lastSync ?? ''}`).join('|');
  useEffect(() => {
    if (autoRunning || !navigator.onLine) return;
    const due = cals.filter((c) => c.on && (c.kind === 'ics-url' || (c.kind === 'google' && hasGoogleSession()))
      && (!c.lastSync || Date.now() - Date.parse(c.lastSync) > AUTO_MIN * 60_000) && !c.error);
    if (!due.length) return;
    autoRunning = true;
    void (async () => { for (const c of due) await syncExtCalendar(c, { interactive: false }).catch(() => undefined); })().finally(() => { autoRunning = false; });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

const ago = (iso?: string) => {
  if (!iso) return 'noch nicht abgeglichen';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return min < 1 ? 'gerade abgeglichen' : min < 60 ? `vor ${min} Min. abgeglichen` : min < 1440 ? `vor ${Math.round(min / 60)} Std. abgeglichen` : `am ${new Date(iso).toLocaleDateString('de-DE')} abgeglichen`;
};

/** Karte im Kalender: weitere (private) Kalender verwalten */
export function ExtCalendarsCard() {
  const s = useSettings();
  const toast = useToast();
  const cals = s.extCalendars ?? [];
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  useExtAutoSync();

  async function sync(c: ExtCalendar) {
    setBusy(c.id);
    try {
      let fileText: string | undefined;
      if (c.kind === 'ics-file') { const f = await pickFile('.ics,text/calendar'); if (!f) return; fileText = await f.text(); }
      const n = await syncExtCalendar(c, { interactive: true, fileText });
      toast(`${c.name}: ${n} Termine`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  }
  async function remove(c: ExtCalendar) {
    if (!confirm(`„${c.name}“ entfernen? Die Termine dieses Kalenders verschwinden aus TechDesk (im Original bleiben sie).`)) return;
    await replaceEvents(c.id, []);
    await saveSettings({ extCalendars: (await currentCals()).filter((x) => x.id !== c.id) });
  }

  return (
    <section className="card ext-cals" id="kalender-verbinden">
      <div className="card-head"><h2><Icon name="calendar" size={18} /> Meine Kalender</h2>
        <button className="btn small" onClick={() => setAdding(true)}>+ Kalender verbinden</button></div>
      {cals.length === 0 ? (
        <p className="muted">Privaten Google-Kalender, iCloud oder Outlook einblenden – dann hast du alle Termine in einem Kalender. Die Termine werden nur gelesen und bleiben auf diesem Gerät.</p>
      ) : (
        <ul className="ext-list">
          {cals.map((c) => (
            <li key={c.id} className={c.on ? '' : 'off'}>
              <label className="ext-color" title="Farbe ändern"><input type="color" value={c.color} onChange={(e) => patchCal(c.id, { color: e.target.value })} aria-label={`Farbe für ${c.name}`} /><i style={{ background: c.color }} /></label>
              <div className="ext-info"><b>{c.name}</b>
                <small className={c.error ? 'neg' : ''}>{KIND_LABEL[c.kind]} · {c.error ?? ago(c.lastSync)}</small></div>
              <label className="check"><input type="checkbox" checked={c.on} onChange={(e) => patchCal(c.id, { on: e.target.checked })} /> anzeigen</label>
              <button className="btn small ghost" disabled={busy === c.id} onClick={() => sync(c)} aria-label={`${c.name} abgleichen`}>{busy === c.id ? '…' : c.kind === 'ics-file' ? 'Datei aktualisieren' : '↻ Abgleichen'}</button>
              <button className="icon" onClick={() => remove(c)} aria-label={`${c.name} entfernen`}><Icon name="x" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {cals.some((c) => c.kind === 'google') && hasGoogleSession() && <button className="btn small ghost" onClick={() => { googleSignOut(); toast('Von Google abgemeldet'); }}>Von Google abmelden</button>}
      {adding && <AddCalendar existing={cals} savedClientId={s.googleClientId ?? DEFAULT_SETTINGS.googleClientId ?? ''} onClose={() => setAdding(false)} />}
    </section>
  );
}

function AddCalendar({ existing, savedClientId, onClose }: { existing: ExtCalendar[]; savedClientId: string; onClose: () => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<ExtKind>('google');
  const nextColor = EXT_COLORS[existing.length % EXT_COLORS.length];
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [color, setColor] = useState(nextColor);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(googleClientId(savedClientId));
  const [gcals, setGcals] = useState<GoogleCalendarInfo[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const have = new Set(existing.filter((c) => c.kind === 'google').map((c) => c.googleId));

  async function add(cals: ExtCalendar[], fileText?: string) {
    await saveSettings({ extCalendars: [...(await currentCals()), ...cals] });
    let total = 0;
    for (const c of cals) total += await syncExtCalendar(c, { interactive: true, fileText }).catch((e: Error) => { toast(`${c.name}: ${e.message}`); return 0; });
    toast(cals.length === 1 ? `${cals[0].name} verbunden · ${total} Termine` : `${cals.length} Kalender verbunden · ${total} Termine`);
    onClose();
  }

  async function connectGoogle() {
    setBusy(true);
    try {
      if (clientId !== googleClientId(savedClientId)) await saveSettings({ googleClientId: clientId.trim() });
      const token = await googleToken(clientId.trim(), true);
      const l = await listGoogleCalendars(token);
      setGcals(l);
      setPick(new Set(l.filter((c) => c.primary && !have.has(c.id)).map((c) => c.id)));
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  const tabs = (
    <div className="seg ext-tabs" role="tablist">
      {(Object.keys(KIND_LABEL) as ExtKind[]).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{KIND_LABEL[k]}</button>)}
    </div>
  );

  if (tab === 'google') return (
    <Modal title="Kalender verbinden" onClose={onClose} footer={<>
      <span className="spacer" /><button className="btn" onClick={onClose}>Abbrechen</button>
      {gcals && <button className="btn primary" disabled={!pick.size || busy} onClick={async () => {
        setBusy(true);
        await add(gcals.filter((g) => pick.has(g.id)).map((g, i) => ({ id: uid(), kind: 'google', googleId: g.id, name: g.primary ? `Google · ${g.summary}` : g.summary, color: /^#[0-9a-f]{6}$/i.test(g.backgroundColor ?? '') ? g.backgroundColor! : EXT_COLORS[(existing.length + i) % EXT_COLORS.length], on: true })));
      }}>{pick.size > 1 ? `${pick.size} Kalender hinzufügen` : 'Hinzufügen'}</button>}
    </>}>
      {tabs}
      {!gcals ? <>
        <p>Melde dich mit deinem <b>privaten Google-Konto</b> an. TechDesk liest deine Termine nur (keine Änderungen) und speichert sie auf diesem Gerät.</p>
        {!googleClientId(savedClientId) && <div className="form">
          <Field label="Google Client-ID" wide hint="Einmalig nötig – wie du sie bekommst, steht in der Anleitung „Google Kalender“ (docs/GOOGLE_KALENDER.md). Die IT kann sie auch für alle fest hinterlegen.">
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="…apps.googleusercontent.com" autoComplete="off" /></Field>
        </div>}
        <button className="btn primary" disabled={busy || !clientId.trim()} onClick={connectGoogle}>{busy ? 'Verbinde …' : 'Mit Google anmelden'}</button>
      </> : <>
        <p className="muted small">Welche Kalender sollen erscheinen?</p>
        <ul className="ext-pick">
          {gcals.map((g) => (
            <li key={g.id}><label className="check">
              <input type="checkbox" disabled={have.has(g.id)} checked={have.has(g.id) || pick.has(g.id)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(g.id); else n.delete(g.id); setPick(n); }} />
              <i className="ext-dot" style={{ background: g.backgroundColor }} /> {g.summary}{g.primary ? ' (Hauptkalender)' : ''}{have.has(g.id) ? ' · schon verbunden' : ''}
            </label></li>
          ))}
        </ul>
      </>}
    </Modal>
  );

  const fileTab = tab === 'ics-file';
  const okUrl = normalizeCalUrl(url);
  return (
    <Modal title="Kalender verbinden" onClose={onClose} footer={<>
      <span className="spacer" /><button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !name.trim() || (!fileTab && !okUrl)} onClick={async () => {
        let fileText: string | undefined;
        if (fileTab) { const f = await pickFile('.ics,text/calendar'); if (!f) return; fileText = await f.text(); }
        setBusy(true);
        await add([{ id: uid(), kind: tab, name: name.trim(), color, on: true, ...(fileTab ? {} : { url: okUrl! }) }], fileText);
      }}>{fileTab ? 'Datei wählen & hinzufügen' : 'Hinzufügen'}</button>
    </>}>
      {tabs}
      <div className="form">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Familie, iCloud, Verein" /></Field>
        <Field label="Farbe"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></Field>
        {!fileTab && <Field label="Kalender-Adresse (ICS / webcal)" wide hint={url && !okUrl ? 'Bitte eine gültige Adresse eingeben.' : undefined}>
          <input inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… oder webcal://…" autoComplete="off" /></Field>}
      </div>
      {fileTab
        ? <p className="muted small">Für Kalender ohne Abo-Link: In der Kalender-App als .ics exportieren und hier auswählen. Zum Aktualisieren später einfach eine neue Datei wählen.</p>
        : <p className="muted small">Wo du den Link findest: <b>iCloud</b> – Kalender teilen → „Öffentlicher Kalender“ · <b>Outlook.com</b> – Einstellungen → Freigegebene Kalender → Kalender veröffentlichen → ICS · <b>Nextcloud</b> – Kalender → Link teilen. Manche Anbieter (z. B. Google) erlauben den direkten Abruf nicht – für Google nimm den Reiter „Google Kalender“.</p>}
    </Modal>
  );
}
