import { describe, expect, it } from 'vitest';
import { expandRrule, googleToEvents, normalizeCalUrl, parseIcsFeed, parseIcsTime, visibleEvents } from './extcal';
import { pad, toISODate } from './dates';
import type { CalendarEvent } from './types';

const feed = (...events: string[]) => ['BEGIN:VCALENDAR', ...events.flatMap((e) => ['BEGIN:VEVENT', e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');

describe('Weitere Kalender: ICS', () => {
  it('UTC-Zeit wird in Ortszeit umgerechnet', () => {
    const d = new Date(Date.UTC(2026, 11, 18, 9, 30));
    expect(parseIcsTime('20261218T093000Z')).toEqual({ date: toISODate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });
    expect(parseIcsTime('20261218T093000', ';TZID=Europe/Berlin')).toEqual({ date: '2026-12-18', time: '09:30' });
    expect(parseIcsTime('20261218', ';VALUE=DATE')).toEqual({ date: '2026-12-18' });
  });
  it('Ganztägig: Endtag exklusiv, abgesagt fällt weg, Text entschlüsselt', () => {
    const l = parseIcsFeed(feed(
      'UID:a\r\nDTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261227\r\nSUMMARY:Weihnachten\\, Familie',
      'UID:b\r\nDTSTART:20261220T100000\r\nDTEND:20261220T110000\r\nSTATUS:CANCELLED\r\nSUMMARY:Abgesagt',
    ), 'c1', '2026-12-01', '2027-12-31');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ title: 'Weihnachten, Familie', startDate: '2026-12-24', endDate: '2026-12-26', type: 'privat', ext: { cal: 'c1' } });
    expect(l[0].id.startsWith('ext-c1-')).toBe(true);
  });
  it('Serien: jährlich (Geburtstag), wöchentlich mit Ausnahme und geändertem Einzeltermin', () => {
    const l = parseIcsFeed(feed(
      'UID:geb\r\nDTSTART;VALUE=DATE:20000305\r\nDTEND;VALUE=DATE:20000306\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Geburtstag Anna',
      'UID:sport\r\nDTSTART:20261201T190000\r\nDTEND:20261201T203000\r\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6\r\nEXDATE:20261203T190000\r\nSUMMARY:Training',
      'UID:sport\r\nRECURRENCE-ID:20261208T190000\r\nDTSTART:20261208T200000\r\nDTEND:20261208T213000\r\nSUMMARY:Training (später)',
    ), 'c1', '2026-01-01', '2027-12-31');
    expect(l.filter((e) => e.title === 'Geburtstag Anna').map((e) => e.startDate)).toEqual(['2026-03-05', '2027-03-05']);
    const t = l.filter((e) => e.title.startsWith('Training')).map((e) => `${e.startDate} ${e.startTime}`).sort();
    expect(t).toEqual(['2026-12-01 19:00', '2026-12-08 20:00', '2026-12-10 19:00', '2026-12-15 19:00', '2026-12-17 19:00']);
  });
  it('RRULE: monatlich am 2. Dienstag, am Monatsletzten, UNTIL und 31. fällt aus', () => {
    expect(expandRrule('FREQ=MONTHLY;BYDAY=2TU;COUNT=3', '2026-01-13', '2027-01-01')).toEqual(['2026-01-13', '2026-02-10', '2026-03-10']);
    expect(expandRrule('FREQ=MONTHLY;BYMONTHDAY=-1;UNTIL=20260331', '2026-01-31', '2027-01-01')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(expandRrule('FREQ=MONTHLY', '2026-01-31', '2026-05-01')).toEqual(['2026-01-31', '2026-03-31']);
    expect(expandRrule('FREQ=DAILY;INTERVAL=2;COUNT=3', '2026-01-01', '2027-01-01')).toEqual(['2026-01-01', '2026-01-03', '2026-01-05']);
  });
  it('Adressen: webcal wird https, Unsinn wird abgelehnt', () => {
    expect(normalizeCalUrl('webcal://p01-caldav.icloud.com/published/2/abc')).toBe('https://p01-caldav.icloud.com/published/2/abc');
    expect(normalizeCalUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeCalUrl('')).toBeNull();
  });
});

describe('Weitere Kalender: Google und Anzeige', () => {
  it('Google-Termine: ganztägig, mit Uhrzeit, abgesagt', () => {
    const d = new Date('2026-12-18T09:00:00+01:00');
    const l = googleToEvents([
      { id: 'x1', summary: 'Urlaub Mallorca', start: { date: '2027-05-01' }, end: { date: '2027-05-08' } },
      { id: 'x2', summary: 'Zahnarzt', location: 'Praxis', start: { dateTime: '2026-12-18T09:00:00+01:00' }, end: { dateTime: '2026-12-18T09:45:00+01:00' } },
      { id: 'x3', status: 'cancelled' },
    ], 'g1');
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ startDate: '2027-05-01', endDate: '2027-05-07', type: 'privat' });
    expect(l[0].startTime).toBeUndefined();
    expect(l[1]).toMatchObject({ title: 'Zahnarzt', startDate: toISODate(d), startTime: `${pad(d.getHours())}:${pad(d.getMinutes())}`, location: 'Praxis' });
  });
  it('ausgeblendete und entfernte Kalender werden nicht angezeigt', () => {
    const ev = (id: string, cal?: string): CalendarEvent => ({ id, title: id, type: 'privat', startDate: '2026-12-18', endDate: '2026-12-18', ...(cal ? { ext: { cal } } : {}) });
    const cals = [{ id: 'a', kind: 'google' as const, name: 'A', color: '#000000', on: true }, { id: 'b', kind: 'ics-url' as const, name: 'B', color: '#000000', on: false }];
    expect(visibleEvents([ev('eigen'), ev('a1', 'a'), ev('b1', 'b'), ev('z1', 'weg')], cals).map((e) => e.id)).toEqual(['eigen', 'a1']);
  });
});
