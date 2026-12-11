import type { DiaryEntry, NumberedItem, ServiceReport } from './types';

export const WHO = ['Multivac', 'Kunde', 'Drittfirma'] as const;
const WHO_EN: Record<string, string> = { Multivac: 'Multivac', Kunde: 'Customer', Drittfirma: 'Third party' };
export const generalGroup = (lang?: 'de' | 'en') => (lang === 'de' ? 'Allgemein' : 'General');

export const isDiary = (r: ServiceReport) => Array.isArray(r.diary);

/** Baugruppen in Berichtsreihenfolge: die festgelegten, dann weitere aus den Einträgen, „Allgemein“ zuletzt */
export function groupOrder(r: ServiceReport): string[] {
  const out = [...(r.groups ?? [])];
  for (const e of r.diary ?? []) if (e.group.trim() && !out.includes(e.group)) out.push(e.group);
  if ((r.diary ?? []).some((e) => !e.group.trim())) out.push('');
  return out;
}

const byDate = (a: DiaryEntry, b: DiaryEntry) => a.date.localeCompare(b.date);
const text = (e: DiaryEntry) => e.text.trim();

function grouped(r: ServiceReport, list: DiaryEntry[], line: (e: DiaryEntry) => string): NumberedItem[] {
  const gen = generalGroup(r.lang);
  return groupOrder(r).flatMap((g) => {
    const es = list.filter((e) => e.group === g && (text(e) || e.photos?.length)).sort(byDate);
    if (!es.length) return [];
    const photos = es.flatMap((e) => e.photos ?? []);
    return [{ title: g || gen, text: es.filter(text).map((e) => `• ${line(e)}`).join('\n'), ...(photos.length ? { photos } : {}) }];
  });
}

export const whoLabel = (who: string | undefined, lang?: 'de' | 'en') => (!who ? '' : lang === 'de' ? who : WHO_EN[who] ?? who);

/**
 * Aus dem Tagebuch wird der Bericht nach dem bisherigen Vorlage-Design:
 * erledigte Stichpunkte → Durchgeführte Arbeiten (je Baugruppe),
 * offene → Weitere Maßnahmen (mit Zuständigkeit), separat gemeldete Probleme → Problemanalyse.
 */
export function fromDiary(r: ServiceReport): ServiceReport {
  if (!isDiary(r)) return r;
  const diary = r.diary!;
  const done = diary.filter((e) => !e.open);
  const open = diary.filter((e) => e.open && text(e));
  const findings = grouped(r, done, text);
  const recommendations = grouped(r, open, (e) => (e.who ? `${text(e)} (${whoLabel(e.who, r.lang)})` : text(e)));
  const hasProblem = (r.problems ?? []).some((p) => p.problem.trim());
  return {
    ...r, findings, recommendations,
    noFurtherMeasures: open.length === 0 && diary.length > 0,
    noProblem: !hasProblem,
  };
}
