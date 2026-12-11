import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Field, useToast } from '../components';
import { useSettings } from '../db';
import { eachDay, formatDateDE, todayISO, uid, weekdayShort } from '../lib/dates';
import { generalGroup, groupOrder, WHO } from '../lib/diary';
import { compressImage, pickImages } from '../lib/images';
import { missingFields } from '../lib/report';
import { T } from '../lib/reportI18n';
import type { DiaryEntry, ReportProblem, ServiceReport } from '../lib/types';
import { ReportPreview } from './ReportDoc';

type Tab = 'tage' | 'gruppen' | 'offen' | 'bericht';
type SetR = (f: (r: ServiceReport) => ServiceReport) => void;

/** Tage des Einsatzes (für die Tagesauswahl beim Eintragen) */
function periodDays(r: ServiceReport): string[] {
  const a = r.arrival || todayISO(), d = r.departure && r.departure >= a ? r.departure : a;
  const days = eachDay(a, d).slice(0, 62);
  for (const e of r.diary ?? []) if (!days.includes(e.date)) days.push(e.date);
  return days.sort();
}

const dayLabel = (iso: string) => `${weekdayShort(iso)}, ${formatDateDE(iso)}`;

/**
 * Bericht als Tagebuch: Stichpunkte während des Einsatzes, je Baugruppe, erledigt oder offen.
 * Daraus macht die App den Bericht im Vorlage-Design (PDF, PowerPoint, FSM-Text).
 */
export function DiaryEditor({ r, setR, out, exports, onHeader }: {
  r: ServiceReport; setR: SetR; out: ServiceReport; exports: ReactNode; onHeader: () => void;
}) {
  const s = useSettings();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('tage');
  const days = useMemo(() => periodDays(r), [r]);
  const today = todayISO();
  const [day, setDay] = useState(() => (days.includes(today) ? today : days[days.length - 1]));
  const [group, setGroup] = useState('');
  const [txt, setTxt] = useState('');
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const diary = r.diary ?? [];
  const groups = groupOrder(r).filter(Boolean);
  const allGroups = [...groups, ...(r.groups ?? []).filter((g) => !groups.includes(g))];
  const gen = generalGroup(s.appLang === 'en' ? 'en' : r.lang);
  const openList = diary.filter((e) => e.open);
  const t = T(s.appLang === 'en' ? 'en' : r.lang);

  const patch = (id: string, p: Partial<DiaryEntry>) => setR((x) => ({ ...x, diary: (x.diary ?? []).map((e) => (e.id === id ? { ...e, ...p } : e)) }));
  const remove = (id: string) => setR((x) => ({ ...x, diary: (x.diary ?? []).filter((e) => e.id !== id) }));
  const set = <K extends keyof ServiceReport>(k: K, v: ServiceReport[K]) => setR((x) => ({ ...x, [k]: v }));

  function add() {
    if (!txt.trim() && !photos.length) return;
    const e: DiaryEntry = { id: uid(), date: day, group, text: txt.trim(), ...(open ? { open: true } : {}), ...(photos.length ? { photos } : {}) };
    setR((x) => ({ ...x, diary: [...(x.diary ?? []), e] }));
    setTxt(''); setPhotos([]); setOpen(false);
    inputRef.current?.focus();
  }
  async function pick(to?: string) {
    const files = await pickImages();
    if (!files.length) return;
    try {
      const ph = await Promise.all(files.map((f) => compressImage(f)));
      if (to) setR((x) => ({ ...x, diary: (x.diary ?? []).map((e) => (e.id === to ? { ...e, photos: [...(e.photos ?? []), ...ph] } : e)) }));
      else setPhotos((p) => [...p, ...ph]);
    } catch (e) { toast((e as Error).message); }
  }
  function addGroup() {
    const n = prompt('Name der Baugruppe (z. B. Roboter Kartonierung)')?.trim();
    if (!n) return;
    if (allGroups.includes(n)) { setGroup(n); return; }
    setR((x) => ({ ...x, groups: [...(x.groups ?? []), n] }));
    setGroup(n);
  }
  function renameGroup(old: string) {
    const n = prompt('Baugruppe umbenennen', old)?.trim();
    if (!n || n === old) return;
    setR((x) => ({ ...x, groups: (x.groups ?? []).map((g) => (g === old ? n : g)), diary: (x.diary ?? []).map((e) => (e.group === old ? { ...e, group: n } : e)) }));
    if (group === old) setGroup(n);
  }
  function removeGroup(g: string) {
    setR((x) => ({ ...x, groups: (x.groups ?? []).filter((y) => y !== g) }));
    if (group === g) setGroup('');
  }
  function escalate(e: DiaryEntry) {
    if (!confirm('Als eigenes Problem melden? Der Punkt wird mit Ursache und Lösung separat erfasst und erscheint im Bericht unter Problemanalyse.')) return;
    const p: ReportProblem = { problem: e.text, cause: '', solution: '', measures: '', ...(e.photos?.length ? { photos: e.photos } : {}) };
    setR((x) => ({ ...x, problems: [...(x.problems ?? []).filter((q) => q.problem.trim() || q.cause.trim()), p], diary: (x.diary ?? []).filter((d) => d.id !== e.id) }));
  }
  const setProblem = (i: number, p: Partial<ReportProblem>) => setR((x) => ({ ...x, problems: (x.problems ?? []).map((q, j) => (j === i ? { ...q, ...p } : q)) }));
  const toGroup = (g: string) => { setGroup(g); setTab('tage'); setTimeout(() => inputRef.current?.focus(), 50); };

  const entry = (e: DiaryEntry, meta: string) => (
    <li key={e.id} className={'d-entry' + (e.open ? ' is-open' : '')}>
      <button type="button" className={'d-mark' + (e.open ? ' open' : '')} onClick={() => patch(e.id, { open: !e.open })}
        aria-label={e.open ? 'Offen – als erledigt markieren' : 'Erledigt – als offen markieren'} title={e.open ? 'Offen' : 'Erledigt'} />
      <div className="d-body">
        {editing === e.id ? (
          <div className="d-edit">
            <textarea autoFocus rows={2} value={e.text} onChange={(ev) => patch(e.id, { text: ev.target.value })} />
            <div className="row">
              <select value={e.group} onChange={(ev) => patch(e.id, { group: ev.target.value })} aria-label="Baugruppe">
                <option value="">{gen}</option>
                {allGroups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <select value={e.date} onChange={(ev) => patch(e.id, { date: ev.target.value })} aria-label="Tag">
                {days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}
              </select>
            </div>
            <div className="row">
              <button className="btn small" onClick={() => pick(e.id)}>📷 Foto</button>
              <button className="btn small danger" onClick={() => { if (!e.text.trim() || confirm('Stichpunkt löschen?')) remove(e.id); }}>Löschen</button>
              <span className="spacer" />
              <button className="btn small primary" onClick={() => setEditing(null)}>Fertig</button>
            </div>
          </div>
        ) : (
          <button type="button" className="d-text" onClick={() => setEditing(e.id)} title="Bearbeiten">{e.text || <i className="muted">Nur Foto</i>}</button>
        )}
        {(meta || (e.open && e.who)) && <small className="muted">{[meta, e.open && e.who].filter(Boolean).join(' · ')}</small>}
        {(e.photos?.length ?? 0) > 0 && (
          <div className="thumbs">{e.photos!.map((p, k) => (
            <div key={k} className="thumb"><img src={p} alt={`Foto ${k + 1}`} />
              <button className="icon" aria-label="Foto entfernen" onClick={() => patch(e.id, { photos: e.photos!.filter((_, m) => m !== k) })}>✕</button></div>
          ))}</div>
        )}
      </div>
    </li>
  );

  const composer = (
    <div className="d-composer card">
      <div className="pills scroll" role="radiogroup" aria-label="Baugruppe">
        <button type="button" role="radio" aria-checked={group === ''} className={group === '' ? 'pill on' : 'pill'} onClick={() => setGroup('')}>{gen}</button>
        {allGroups.map((g) => <button key={g} type="button" role="radio" aria-checked={group === g} className={group === g ? 'pill on' : 'pill'} onClick={() => setGroup(g)}>{g}</button>)}
        <button type="button" className="pill add" onClick={addGroup}>+ Baugruppe</button>
      </div>
      {photos.length > 0 && <div className="thumbs">{photos.map((p, k) => <div key={k} className="thumb"><img src={p} alt={`Foto ${k + 1}`} /><button className="icon" aria-label="Foto entfernen" onClick={() => setPhotos(photos.filter((_, m) => m !== k))}>✕</button></div>)}</div>}
      <div className="d-input">
        <button type="button" className="btn icon-btn" onClick={() => pick()} aria-label="Foto hinzufügen" title="Foto">📷</button>
        <textarea ref={inputRef} rows={1} value={txt} placeholder="Neuer Stichpunkt …" onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }} />
        <button type="button" className="btn primary" onClick={add} disabled={!txt.trim() && !photos.length}>Eintragen</button>
      </div>
      <div className="d-opts">
        <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Noch offen</label>
        {days.length > 1 && (
          <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Tag">
            {days.map((d) => <option key={d} value={d}>{d === today ? 'Heute' : dayLabel(d)}</option>)}
          </select>
        )}
      </div>
    </div>
  );

  const byDay = days.map((d) => ({ d, es: diary.filter((e) => e.date === d) })).filter((x) => x.es.length);
  const missing = missingFields(out);

  return (
    <div className="split">
      <div className="editor diary">
        <button type="button" className="card d-head" onClick={onHeader} aria-label="Berichtskopf bearbeiten">
          <span><b>{[r.customer, r.site].filter(Boolean).join(' · ') || 'Berichtskopf'}</b>
            <small className="muted">{[r.servicePeriod, r.projectNumber && `Projekt ${r.projectNumber}`, r.machineNumbers && `Masch.-Nr. ${r.machineNumbers}`].filter(Boolean).join(' · ')}</small></span>
          <span className="d-head-edit">✎ Kopf</span>
        </button>

        <div className="travel-tabs d-tabs" role="tablist" aria-label="Bericht">
          {([['tage', 'Tage'], ['gruppen', 'Baugruppen'], ['offen', `Offen${openList.length ? ` · ${openList.length}` : ''}`], ['bericht', 'Bericht']] as [Tab, string][]).map(([k, l]) => (
            <a key={k} role="tab" href={`#/berichte/${r.id}`} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setTab(k); }}>{l}</a>
          ))}
        </div>

        {tab === 'tage' && <>
          {byDay.length === 0 && (
            <div className="card d-empty">
              <b>Schreib einfach mit, was du machst.</b>
              <p className="muted small">Ein Stichpunkt pro Sache, z. B. „Greifer neu eingemessen“. Tippe eine Baugruppe an, damit der Bericht danach sortiert wird. Was noch nicht fertig ist, markierst du als offen.</p>
            </div>
          )}
          {byDay.map(({ d, es }) => (
            <section key={d} className="d-day">
              <h3>{d === today ? `Heute · ${dayLabel(d)}` : dayLabel(d)} <small className="muted">{es.length} {es.length === 1 ? 'Punkt' : 'Punkte'}</small></h3>
              <ul className="d-list card">{es.map((e) => entry(e, e.group || gen))}</ul>
            </section>
          ))}
          {composer}
        </>}

        {tab === 'gruppen' && <>
          {[...allGroups, ...(diary.some((e) => !e.group) ? [''] : [])].map((g) => {
            const es = diary.filter((e) => e.group === g);
            const o = es.filter((e) => e.open).length;
            return (
              <details key={g || '_'} className="card d-group" open={es.length > 0}>
                <summary>
                  <b>{g || gen}</b>
                  <small className="muted">{es.length} {es.length === 1 ? 'Punkt' : 'Punkte'}{o ? ` · ${o} offen` : ''}</small>
                </summary>
                {es.length > 0 && <ul className="d-list">{[...es].sort((a, b) => a.date.localeCompare(b.date)).map((e) => entry(e, dayLabel(e.date)))}</ul>}
                <div className="row">
                  <button className="btn small" onClick={() => toGroup(g)}>+ Stichpunkt zu {g || gen}</button>
                  {g && <button className="btn small ghost" onClick={() => renameGroup(g)}>Umbenennen</button>}
                  {g && !es.length && <button className="btn small ghost" onClick={() => removeGroup(g)}>Entfernen</button>}
                </div>
              </details>
            );
          })}
          {!allGroups.length && !diary.length && <p className="muted small">Lege die Baugruppen der Anlage an, z. B. Einfahren, Roboter Kartonierung, Kartonaufrichter, Software. Der Bericht wird danach sortiert.</p>}
          <button className="btn" onClick={addGroup}>+ Baugruppe hinzufügen</button>
        </>}

        {tab === 'offen' && <>
          <p className="muted small">Abhaken, wenn erledigt – der Punkt wird dann ein normaler Stichpunkt. Was offen bleibt, steht im Bericht unter „{t.further}“.</p>
          {openList.length === 0 && <div className="card d-empty"><b>Nichts offen.</b><p className="muted small">Markiere beim Eintragen „Noch offen“ oder tippe im Tagebuch auf den Punkt vor einem Eintrag.</p></div>}
          {openList.map((e) => (
            <div key={e.id} className="card d-open">
              <div className="d-open-row">
                <label className="d-check"><input type="checkbox" checked={false} onChange={() => patch(e.id, { open: false })} aria-label="Als erledigt abhaken" /></label>
                <div className="d-body">
                  <span>{e.text}</span>
                  <small className="muted">{e.group || gen} · {dayLabel(e.date)}</small>
                </div>
              </div>
              <div className="d-who" role="radiogroup" aria-label="Zuständig">
                <span className="muted small">Zuständig:</span>
                {WHO.map((w) => <button key={w} type="button" role="radio" aria-checked={e.who === w} className={e.who === w ? 'pill on' : 'pill'} onClick={() => patch(e.id, { who: e.who === w ? undefined : w })}>{w}</button>)}
              </div>
              <button type="button" className="link-btn" onClick={() => escalate(e)}>Gravierend? Als eigenes Problem melden</button>
            </div>
          ))}
          <section className="card d-problems">
            <h2>Eigene Probleme</h2>
            <p className="muted small">Gravierendes wird separat mit Ursache und Lösung erfasst und erscheint im Bericht unter „{t.step11}“.</p>
            {(r.problems ?? []).map((pr, i) => (
              <div key={i} className="item-edit problem-edit">
                <div className="item-head">
                  <span className="num">{String(i + 1).padStart(2, '0')}</span>
                  <input placeholder={`${t.problem} *`} value={pr.problem} onChange={(e) => setProblem(i, { problem: e.target.value })} />
                  <button className="icon" title="Entfernen" onClick={() => { if (!(pr.problem || pr.cause || pr.solution || pr.measures) || confirm('Dieses Problem entfernen?')) set('problems', (r.problems ?? []).filter((_, j) => j !== i)); }}>✕</button>
                </div>
                <Field label={t.cause} wide><textarea rows={2} value={pr.cause} onChange={(e) => setProblem(i, { cause: e.target.value })} /></Field>
                <Field label={t.solution} wide><textarea rows={2} value={pr.solution} onChange={(e) => setProblem(i, { solution: e.target.value })} /></Field>
                <Field label={t.problemMeasures} wide><textarea rows={2} value={pr.measures} onChange={(e) => setProblem(i, { measures: e.target.value })} /></Field>
                {(pr.photos?.length ?? 0) > 0 && <div className="thumbs">{pr.photos!.map((ph, k) => <div key={k} className="thumb"><img src={ph} alt={`Foto ${k + 1}`} /><button className="icon" aria-label="Foto entfernen" onClick={() => setProblem(i, { photos: pr.photos!.filter((_, m) => m !== k) })}>✕</button></div>)}</div>}
              </div>
            ))}
            <button className="btn small" onClick={() => set('problems', [...(r.problems ?? []), { problem: '', cause: '', solution: '', measures: '' }])}>+ Problem erfassen</button>
          </section>
        </>}

        {tab === 'bericht' && <>
          <p className="muted small">So wird der Bericht – direkt aus deinen Stichpunkten. Ändern geht im Tagebuch. Hier fehlt nur noch die Übergabe.</p>
          <section className="card">
            <h2>Übergabe</h2>
            <label className="check"><input type="checkbox" checked={!!r.noCounter} onChange={(e) => set('noCounter', e.target.checked)} /> {t.noCounter}</label>
            {!r.noCounter && (
              <div className="form">
                <Field label={`${t.hours} *`}><input inputMode="numeric" value={r.operatingHours ?? ''} onChange={(e) => set('operatingHours', e.target.value.replace(/\D/g, ''))} placeholder="z. B. 12450" /></Field>
                <Field label={`${t.cycles} *`}><input inputMode="numeric" value={r.machineCycles ?? ''} onChange={(e) => set('machineCycles', e.target.value.replace(/\D/g, ''))} placeholder="z. B. 3840000" /></Field>
              </div>
            )}
            <p className="d-q">{t.safetyShort}? <b className="req">*</b></p>
            <div className="seg-toggle" role="radiogroup" aria-label={t.safetyShort}>
              {(['ja', 'nein'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={r.safetyOk === k} className={r.safetyOk === k ? 'on' : ''} onClick={() => set('safetyOk', k)}>{k === 'ja' ? t.yes : t.no}</button>)}
            </div>
            <Field label={`${t.remarks} (optional)`} wide><textarea rows={2} value={r.customerRemarks ?? ''} onChange={(e) => set('customerRemarks', e.target.value)} /></Field>
          </section>
          <details className="card">
            <summary><b>Weitere Angaben (optional)</b></summary>
            <div className="form">
              <Field label={t.arrival} wide><textarea rows={2} value={r.initialSituation} onChange={(e) => set('initialSituation', e.target.value)} placeholder={t.phArrival} /></Field>
              <Field label={t.conclusion} wide><textarea rows={2} value={r.conclusion} onChange={(e) => set('conclusion', e.target.value)} /></Field>
              <Field label={t.helpdesk} wide hint="Nur im FSM-Text, nicht in Kunden-PDF und PowerPoint"><textarea rows={2} value={r.helpdeskInfo ?? ''} onChange={(e) => set('helpdeskInfo', e.target.value)} placeholder={t.phHelpdesk} /></Field>
            </div>
          </details>
          {missing.length > 0 && <p className="warn">Fehlt noch: {missing.join(', ')}</p>}
          <div className="d-export">{exports}</div>
          <div className="mobile-only-block"><ReportPreview report={out} /></div>
        </>}
      </div>

      <aside className="preview desktop-only">
        <div className="card sticky">
          <h2 style={{ marginTop: 0 }}>Vorschau</h2>
          <ReportPreview report={out} />
        </div>
      </aside>
    </div>
  );
}
