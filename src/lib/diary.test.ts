import { describe, expect, it } from 'vitest';
import { fromDiary, groupOrder } from './diary';
import { emptyReport, fsmText, missingFields } from './report';
import type { ServiceReport } from './types';

function rep(): ServiceReport {
  const r = emptyReport('x', 'Max');
  return { ...r, lang: 'de', findings: [], customer: 'Merit', projectNumber: '384310', machineNumbers: '1', servicePeriod: '08.12.2026', groups: ['Roboter', 'Software'],
    diary: [
      { id: '1', date: '2026-12-09', group: 'Software', text: 'Rezept angelegt' },
      { id: '2', date: '2026-12-08', group: 'Roboter', text: 'Greifer eingemessen' },
      { id: '3', date: '2026-12-08', group: 'Roboter', text: 'Saugnapf bestellen', open: true, who: 'Kunde' },
      { id: '4', date: '2026-12-10', group: '', text: 'Einweisung Bediener' },
    ] };
}

describe('Tagebuch → Bericht', () => {
  it('ordnet Baugruppen wie festgelegt, Allgemein zuletzt', () => {
    expect(groupOrder(rep())).toEqual(['Roboter', 'Software', '']);
  });
  it('macht erledigte Stichpunkte zu Arbeiten je Baugruppe', () => {
    const o = fromDiary(rep());
    expect(o.findings.map((f) => f.title)).toEqual(['Roboter', 'Software', 'Allgemein']);
    expect(o.findings[0].text).toBe('• Greifer eingemessen');
  });
  it('offene Punkte werden weitere Maßnahmen mit Zuständigkeit', () => {
    const o = fromDiary(rep());
    expect(o.recommendations).toEqual([{ title: 'Roboter', text: '• Saugnapf bestellen (Kunde)' }]);
    expect(o.noFurtherMeasures).toBe(false);
    expect(fromDiary({ ...rep(), lang: 'en' }).recommendations[0].text).toContain('(Customer)');
  });
  it('ohne offene Punkte und Probleme: keine weiteren Maßnahmen, kein Problem', () => {
    const r = rep(); r.diary = r.diary!.filter((e) => !e.open);
    const o = fromDiary(r);
    expect(o.noFurtherMeasures).toBe(true);
    expect(o.noProblem).toBe(true);
    const m = missingFields({ ...o, operatingHours: '1', machineCycles: '2', safetyOk: 'ja' });
    expect(m).toEqual([]);
    expect(fsmText(o)).toContain('• Greifer eingemessen');
  });
  it('gemeldetes Problem erscheint in der Problemanalyse', () => {
    const o = fromDiary({ ...rep(), problems: [{ problem: 'Servofehler', cause: '', solution: 'Tausch', measures: '' }] });
    expect(o.noProblem).toBe(false);
    expect(fsmText(o)).toContain('Servofehler');
  });
  it('alte Berichte bleiben unverändert', () => {
    const r = { ...rep(), diary: undefined };
    expect(fromDiary(r)).toBe(r);
  });
});
