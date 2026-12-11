import { useRef, useState, type ReactNode } from 'react';
import { Field, useToast } from '../components';
import { useSettings } from '../db';
import { compressImage, pickImages } from '../lib/images';
import { missingFields } from '../lib/report';
import { T } from '../lib/reportI18n';
import type { ReportProblem, ServiceReport } from '../lib/types';
import { ReportPreview } from './ReportDoc';

type SetR = (f: (r: ServiceReport) => ServiceReport) => void;
type ListKey = 'statusItems' | 'workItems' | 'openItems';

/** Stichpunktliste: jede Zeile ein Punkt, Enter fügt den nächsten an */
function Bullets({ items, onChange, placeholder, addLabel }: { items: string[]; onChange: (x: string[]) => void; placeholder: string; addLabel: string }) {
  const [draft, setDraft] = useState('');
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const add = () => { if (!draft.trim()) return; onChange([...items, draft.trim()]); setDraft(''); };
  return (
    <div className="bullets">
      {items.map((x, i) => (
        <div key={i} className="bullet">
          <span className="dot" aria-hidden />
          <textarea ref={(el) => { refs.current[i] = el; }} rows={1} value={x} aria-label={`Punkt ${i + 1}`}
            onChange={(e) => onChange(items.map((y, j) => (j === i ? e.target.value : y)))}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !x) { e.preventDefault(); onChange(items.filter((_, j) => j !== i)); refs.current[i - 1]?.focus(); }
            }} />
          <button type="button" className="icon" aria-label="Punkt entfernen" title="Entfernen" onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <div className="bullet new">
        <span className="dot" aria-hidden />
        <textarea rows={1} value={draft} placeholder={placeholder} aria-label={addLabel} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }} onBlur={add} />
        <button type="button" className="btn small" onClick={add} disabled={!draft.trim()}>+</button>
      </div>
    </div>
  );
}

/**
 * Kurzbericht: Aktueller Status, Durchgeführte Arbeiten, Offene Punkte – jeweils Stichpunkte.
 * Daraus macht die App den Bericht im Vorlage-Design (PDF, PowerPoint, FSM-Text).
 */
export function SimpleEditor({ r, setR, out, exports, onHeader }: {
  r: ServiceReport; setR: SetR; out: ServiceReport; exports: ReactNode; onHeader: () => void;
}) {
  const s = useSettings();
  const toast = useToast();
  const t = T(s.appLang === 'en' ? 'en' : r.lang);
  const set = <K extends keyof ServiceReport>(k: K, v: ServiceReport[K]) => setR((x) => ({ ...x, [k]: v }));
  const list = (k: ListKey) => (r[k] ?? []) as string[];
  const setProblem = (i: number, p: Partial<ReportProblem>) => setR((x) => ({ ...x, problems: (x.problems ?? []).map((q, j) => (j === i ? { ...q, ...p } : q)) }));
  const missing = missingFields(out);
  const problems = r.problems ?? [];

  async function addPhotos() {
    const files = await pickImages();
    if (!files.length) return;
    try { const ph = await Promise.all(files.map((f) => compressImage(f))); setR((x) => ({ ...x, workPhotos: [...(x.workPhotos ?? []), ...ph] })); } catch (e) { toast((e as Error).message); }
  }

  const sections: [ListKey, string, string][] = [
    ['statusItems', t.status, 'z. B. Anlage läuft im Automatikbetrieb'],
    ['workItems', t.workDone, 'z. B. Greifer neu eingemessen'],
    ['openItems', t.openItems, 'z. B. Ready-Signal von Eclipse fehlt'],
  ];

  return (
    <div className="split">
      <div className="editor simple">
        <button type="button" className="card s-head" onClick={onHeader} aria-label="Berichtskopf bearbeiten">
          <span><b>{[r.customer, r.site].filter(Boolean).join(' · ') || 'Berichtskopf'}</b>
            <small className="muted">{[r.servicePeriod, r.projectNumber && `Projekt ${r.projectNumber}`, r.machineNumbers && `Masch.-Nr. ${r.machineNumbers}`].filter(Boolean).join(' · ')}</small></span>
          <span className="s-head-edit">✎ Kopf</span>
        </button>

        {sections.map(([k, title, ph], i) => (
          <section key={k} className="card s-sec">
            <h2><span className="s-n">{i + 1}</span> {title}</h2>
            <Bullets items={list(k)} onChange={(x) => set(k, x)} placeholder={ph} addLabel={`${title}: neuer Punkt`} />
            {k === 'workItems' && <>
              {(r.workPhotos?.length ?? 0) > 0 && (
                <div className="thumbs">{r.workPhotos!.map((p, m) => (
                  <div key={m} className="thumb"><img src={p} alt={`Foto ${m + 1}`} />
                    <button className="icon" aria-label="Foto entfernen" onClick={() => set('workPhotos', r.workPhotos!.filter((_, j) => j !== m))}>✕</button></div>
                ))}</div>
              )}
              <button type="button" className="btn small s-photo" onClick={addPhotos}>📷 Foto</button>
            </>}
          </section>
        ))}

        <section className="card s-sec">
          <h2>Übergabe</h2>
          <label className="check"><input type="checkbox" checked={!!r.noCounter} onChange={(e) => set('noCounter', e.target.checked)} /> {t.noCounter}</label>
          {!r.noCounter && (
            <div className="form">
              <Field label={`${t.hours} *`}><input inputMode="numeric" value={r.operatingHours ?? ''} onChange={(e) => set('operatingHours', e.target.value.replace(/\D/g, ''))} placeholder="z. B. 12450" /></Field>
              <Field label={`${t.cycles} *`}><input inputMode="numeric" value={r.machineCycles ?? ''} onChange={(e) => set('machineCycles', e.target.value.replace(/\D/g, ''))} placeholder="z. B. 3840000" /></Field>
            </div>
          )}
          <p className="s-q">{t.safetyShort}? <b className="req">*</b></p>
          <div className="seg-toggle" role="radiogroup" aria-label={t.safetyShort}>
            {(['ja', 'nein'] as const).map((k) => <button key={k} type="button" role="radio" aria-checked={r.safetyOk === k} className={r.safetyOk === k ? 'on' : ''} onClick={() => set('safetyOk', k)}>{k === 'ja' ? t.yes : t.no}</button>)}
          </div>
          <Field label={`${t.remarks} (optional)`} wide><textarea rows={2} value={r.customerRemarks ?? ''} onChange={(e) => set('customerRemarks', e.target.value)} /></Field>
        </section>

        <details className="card" open={problems.length > 0}>
          <summary><b>Gravierendes Problem separat erfassen (optional)</b></summary>
          {problems.map((pr, i) => (
            <div key={i} className="item-edit problem-edit">
              <div className="item-head">
                <span className="num">{String(i + 1).padStart(2, '0')}</span>
                <input placeholder={`${t.problem} *`} value={pr.problem} onChange={(e) => setProblem(i, { problem: e.target.value })} />
                <button className="icon" title="Entfernen" onClick={() => { if (!(pr.problem || pr.cause || pr.solution || pr.measures) || confirm('Dieses Problem entfernen?')) set('problems', problems.filter((_, j) => j !== i)); }}>✕</button>
              </div>
              <Field label={t.cause} wide><textarea rows={2} value={pr.cause} onChange={(e) => setProblem(i, { cause: e.target.value })} /></Field>
              <Field label={t.solution} wide><textarea rows={2} value={pr.solution} onChange={(e) => setProblem(i, { solution: e.target.value })} /></Field>
              <Field label={t.problemMeasures} wide><textarea rows={2} value={pr.measures} onChange={(e) => setProblem(i, { measures: e.target.value })} /></Field>
            </div>
          ))}
          <button className="btn small" onClick={() => set('problems', [...problems, { problem: '', cause: '', solution: '', measures: '' }])}>+ Problem erfassen</button>
        </details>

        <details className="card">
          <summary><b>Weitere Angaben (optional)</b></summary>
          <div className="form">
            <Field label={t.arrival} wide><textarea rows={2} value={r.initialSituation} onChange={(e) => set('initialSituation', e.target.value)} placeholder={t.phArrival} /></Field>
            <Field label={t.helpdesk} wide hint="Nur im FSM-Text, nicht in Kunden-PDF und PowerPoint"><textarea rows={2} value={r.helpdeskInfo ?? ''} onChange={(e) => set('helpdeskInfo', e.target.value)} placeholder={t.phHelpdesk} /></Field>
          </div>
        </details>

        {missing.length > 0 && <p className="warn">Fehlt noch: {missing.join(', ')}</p>}
        <div className="s-export">{exports}</div>
        <div className="mobile-only-block"><ReportPreview report={out} /></div>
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
