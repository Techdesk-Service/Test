import { describe, expect, it } from 'vitest';
import { chunkText, emptyReport, fsmText, M, missingFields, reportPages, textLines } from './report';

const base = () => ({
  ...emptyReport('r1', 'Max Muster'), lang: 'en' as const, customer: 'Merit', site: 'Galway', projectNumber: '194168', machineNumbers: '384310',
  servicePeriod: '08.12.2026 - 12.12.2026', topic: 'Commissioning', operatingHours: '57', machineCycles: '29363',
});
const pages = (html: string) => html.split('<section class="page"').length - 1;

describe('Bericht: leere Kopffelder', () => {
  it('zeigt keine Platzhalter für leere Maschine und Einsatzart', () => {
    const html = reportPages(base(), { companyName: 'X' });
    expect(html).not.toContain(M);
    expect(html).not.toContain('Type of assignment');
    expect(html).not.toContain('>Equipment<');
    expect(html).not.toContain('cover-sub');
  });
  it('zeigt eingetragene Felder', () => {
    const html = reportPages({ ...base(), equipment: 'R 245', assignmentType: 'Repair' }, { companyName: 'X' });
    expect(html).toContain('R 245');
    expect(html).toContain('<div class="cover-sub">Repair</div>');
  });
  it('FSM-Text und Pflichtfelder ohne Maschine, Einsatzart und Standort', () => {
    const r = { ...base(), site: '' };
    expect(missingFields(r)).not.toContain('Equipment');
    expect(missingFields(r)).not.toContain('Type of assignment');
    expect(missingFields(r)).not.toContain('Site');
    const txt = fsmText(r);
    expect(txt).not.toMatch(/Equipment:|Type of assignment:/);
    expect(txt).toContain('Customer: Merit');
  });
});

describe('Bericht: Seitenumbruch', () => {
  it('teilt Text an Zeilen und behält alles', () => {
    const text = Array.from({ length: 30 }, (_, i) => `- Zeile ${i + 1}`).join('\n');
    const parts = chunkText(text, 80, 10, 20);
    expect(parts.map((p) => textLines(p, 80))).toEqual([10, 20]);
    expect(parts.join('\n')).toBe(text);
  });
  it('teilt überlange Zeilen an Wortgrenzen', () => {
    const parts = chunkText('wort '.repeat(200).trim(), 50, 5, 5);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => textLines(p, 50) <= 5)).toBe(true);
  });
  it('langer Zustand beim Eintreffen bekommt eine Folgeseite statt in die Fußzeile zu laufen', () => {
    const long = Array.from({ length: 70 }, (_, i) => `- Schritt ${i + 1}: Einstellungen vorgenommen und getestet`).join('\n');
    const short = reportPages(base(), { companyName: 'X' });
    const html = reportPages({ ...base(), initialSituation: long }, { companyName: 'X' });
    expect(pages(html)).toBeGreaterThanOrEqual(pages(short) + 1);
    expect(html).toContain('(cont.)');
    expect(html).toContain('Schritt 70:');
  });
  it('viele lange Arbeiten werden auf mehrere Seiten verteilt', () => {
    const findings = Array.from({ length: 4 }, (_, i) => ({ title: `Arbeit ${i + 1}`, text: 'Text '.repeat(400) }));
    const html = reportPages({ ...base(), findings }, { companyName: 'X' });
    expect(pages(html)).toBeGreaterThan(5);
  });
});
