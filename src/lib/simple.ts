import { T } from './reportI18n';
import type { ServiceReport } from './types';

const lines = (xs?: string[]) => (xs ?? []).map((x) => x.trim()).filter(Boolean);
const bullets = (xs: string[]) => xs.map((x) => `• ${x}`).join('\n');

/** Neuer Kurzbericht: Aktueller Status, Durchgeführte Arbeiten, Offene Punkte */
export const isSimple = (r: ServiceReport) => !!r.simple || Array.isArray(r.diary);

/** Entwürfe aus dem Tagebuch-Editor in den Kurzbericht übernehmen */
export function migrateSimple(r: ServiceReport): ServiceReport {
  if (!Array.isArray(r.diary)) return r;
  const d = [...r.diary].sort((a, b) => a.date.localeCompare(b.date));
  const { diary: _d, groups: _g, ...rest } = r;
  return {
    ...rest, simple: true,
    workItems: [...lines(r.workItems), ...d.filter((e) => !e.open && e.text.trim()).map((e) => e.text.trim())],
    openItems: [...lines(r.openItems), ...d.filter((e) => e.open && e.text.trim()).map((e) => e.text.trim())],
    workPhotos: [...(r.workPhotos ?? []), ...d.flatMap((e) => e.photos ?? [])],
    statusItems: r.statusItems ?? [],
  };
}

/**
 * Aus den drei Punkten wird der Bericht nach dem bisherigen Vorlage-Design:
 * Durchgeführte Arbeiten → Arbeitsbericht, Offene Punkte → Weitere Maßnahmen,
 * Aktueller Status → eigener Abschnitt nach den allgemeinen Informationen.
 */
export function fromSimple(r0: ServiceReport): ServiceReport {
  if (!isSimple(r0)) return r0;
  const r = migrateSimple(r0);
  const t = T(r.lang);
  const work = lines(r.workItems), open = lines(r.openItems), photos = r.workPhotos ?? [];
  return {
    ...r,
    status: bullets(lines(r.statusItems)),
    findings: work.length || photos.length ? [{ title: t.workDone, text: bullets(work), ...(photos.length ? { photos } : {}) }] : [],
    recommendations: open.length ? [{ title: t.openItems, text: bullets(open) }] : [],
    openItems: [],
    noFurtherMeasures: open.length === 0 && work.length > 0,
    noProblem: !(r.problems ?? []).some((p) => p.problem.trim()),
  };
}
