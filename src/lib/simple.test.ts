import { describe, expect, it } from 'vitest';
import { fromSimple, migrateSimple } from './simple';
import { emptyReport, fsmText, missingFields, reportPages } from './report';
import type { ServiceReport } from './types';

function rep(): ServiceReport {
  const r = emptyReport('x', 'Max');
  return { ...r, lang: 'de', simple: true, findings: [], customer: 'Merit', projectNumber: '384310', machineNumbers: '1', servicePeriod: '08.12.2026',
    statusItems: ['Anlage läuft im Automatikbetrieb', ''], workItems: ['Greifer eingemessen', 'Rezept angelegt'], openItems: ['Saugnapf bestellen'] };
}

describe('Kurzbericht → Bericht', () => {
  it('Arbeiten und offene Punkte als Stichpunkte', () => {
    const o = fromSimple(rep());
    expect(o.findings).toEqual([{ title: 'Durchgeführte Arbeiten', text: '• Greifer eingemessen\n• Rezept angelegt' }]);
    expect(o.recommendations).toEqual([{ title: 'Offene Punkte', text: '• Saugnapf bestellen' }]);
    expect(o.openItems).toEqual([]);
    expect(o.noFurtherMeasures).toBe(false);
    expect(o.status).toBe('• Anlage läuft im Automatikbetrieb');
  });
  it('Status erscheint im FSM-Text und im PDF', () => {
    const o = fromSimple(rep());
    expect(fsmText(o)).toContain('Aktueller Status:\n• Anlage läuft im Automatikbetrieb');
    expect(reportPages(o, { companyName: 'X', logoDataUrl: '' })).toContain('Aktueller Status');
  });
  it('ohne offene Punkte: keine weiteren Maßnahmen; vollständig mit Übergabe', () => {
    const o = fromSimple({ ...rep(), openItems: [] });
    expect(o.noFurtherMeasures).toBe(true);
    expect(missingFields({ ...o, operatingHours: '1', machineCycles: '2', safetyOk: 'ja' })).toEqual([]);
  });
  it('übernimmt Tagebuch-Entwürfe', () => {
    const r = { ...emptyReport('y'), diary: [
      { id: '1', date: '2026-12-09', group: 'A', text: 'B erledigt' },
      { id: '2', date: '2026-12-08', group: 'A', text: 'A erledigt' },
      { id: '3', date: '2026-12-08', group: '', text: 'noch offen', open: true },
    ] } as ServiceReport;
    const m = migrateSimple(r);
    expect(m.simple).toBe(true);
    expect(m.diary).toBeUndefined();
    expect(m.workItems).toEqual(['A erledigt', 'B erledigt']);
    expect(m.openItems).toEqual(['noch offen']);
  });
  it('alte Berichte bleiben unverändert', () => {
    const r = { ...rep(), simple: undefined };
    expect(fromSimple(r)).toBe(r);
  });
});
