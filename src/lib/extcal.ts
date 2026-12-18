/** Weitere Kalender (privater Google-Kalender, iCloud, Outlook …) in den TechDesk-Kalender einblenden – nur lesend */
import { addDays, daysBetween, pad, toISODate, weekday } from './dates';
import type { CalendarEvent } from './types';

export type ExtKind = 'google' | 'ics-url' | 'ics-file';

export interface ExtCalendar {
  id: string;
  kind: ExtKind;
  name: string;
  color: string;
  /** im Kalender und auf der Startseite anzeigen */
  on: boolean;
  /** ics-url: Adresse des Kalender-Abos */
  url?: string;
  /** google: Kalender-ID bei Google */
  googleId?: string;
  lastSync?: string; // ISO-Zeitpunkt
  error?: string;
}

export const EXT_COLORS = ['#e67c73', '#f4511e', '#f6bf26', '#33b679', '#0b8043', '#039be5', '#3f51b5', '#7986cb', '#8e24aa', '#616161'];

/** Zeitraum, der abgeglichen wird: 3 Monate zurück, gut ein Jahr voraus */
export function syncWindow(today: string): { from: string; to: string } {
  return { from: addDays(today, -90), to: addDays(today, 400) };
}

export const extPrefix = (calId: string) => `ext-${calId}-`;
export const isExt = (e: CalendarEvent) => !!e.ext;

/** Nur Termine sichtbarer Kalender; eigene Termine immer */
export function visibleEvents(events: CalendarEvent[], cals: ExtCalendar[] | undefined): CalendarEvent[] {
  const hidden = new Set((cals ?? []).filter((c) => !c.on).map((c) => c.id));
  const known = new Set((cals ?? []).map((c) => c.id));
  return events.filter((e) => !e.ext || (known.has(e.ext.cal) && !hidden.has(e.ext.cal)));
}

export function extColor(e: CalendarEvent, cals: ExtCalendar[] | undefined): string | undefined {
  return e.ext ? cals?.find((c) => c.id === e.ext!.cal)?.color : undefined;
}

/** webcal:// → https://, sonst nur https (oder http für interne Rechner) */
export function normalizeCalUrl(raw: string): string | null {
  let u = raw.trim();
  if (!u) return null;
  u = u.replace(/^webcals?:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const p = new URL(u);
    if (p.protocol !== 'https:' && p.protocol !== 'http:') return null;
    return p.toString();
  } catch { return null; }
}

// ---------- ICS lesen ----------

const unescapeIcs = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

interface Stamp { date: string; time?: string }

/** DTSTART/DTEND-Wert → lokales Datum/Uhrzeit. „Z“ = UTC und wird umgerechnet, TZID/ohne Zone gilt als Ortszeit */
export function parseIcsTime(raw: string, params = ''): Stamp | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  void params; // TZID: als Ortszeit des Geräts lesen
  if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  if (m[7]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
    return { date: toISODate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

interface Prop { params: string; value: string }
function props(block: string): Map<string, Prop[]> {
  const out = new Map<string, Prop[]>();
  for (const line of block.split(/\r?\n/)) {
    const m = line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/);
    if (!m) continue;
    const l = out.get(m[1]) ?? [];
    l.push({ params: m[2], value: m[3] });
    out.set(m[1], l);
  }
  return out;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** n-ter Wochentag im Monat (n < 0: vom Monatsende) */
function nthWeekday(y: number, m: number, wd: number, n: number): string | null {
  if (n > 0) {
    const first = weekday(isoOf(y, m, 1));
    const day = 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
    return day <= daysInMonth(y, m) ? isoOf(y, m, day) : null;
  }
  const last = daysInMonth(y, m);
  const lw = weekday(isoOf(y, m, last));
  const day = last - ((lw - wd + 7) % 7) + (n + 1) * 7;
  return day >= 1 ? isoOf(y, m, day) : null;
}

/** Starttage einer Serie (RRULE) bis „to“ – DAILY, WEEKLY, MONTHLY, YEARLY mit INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY */
export function expandRrule(rule: string, start: string, to: string): string[] {
  const r = Object.fromEntries(rule.split(';').map((p) => p.split('=') as [string, string]));
  const freq = r.FREQ;
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? parseIcsTime(r.UNTIL)?.date ?? to : to;
  const end = until < to ? until : to;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? Number(m[1]) : 0, wd: DAYS.indexOf(m[2]) } : null; }).filter((x): x is { n: number; wd: number } => !!x && x.wd >= 0) : [];
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number).filter(Boolean) : [];
  const out: string[] = [];
  const push = (d: string) => { if (d >= start && d <= end && out.length < count) out.push(d); };
  const [sy, sm, sd] = start.split('-').map(Number);
  for (let i = 0; i < 2000 && out.length < count; i++) {
    if (freq === 'DAILY') {
      const d = addDays(start, i * interval);
      if (d > end) break;
      if (!byday.length || byday.some((b) => b.wd === weekday(d))) push(d);
    } else if (freq === 'WEEKLY') {
      const monday = addDays(start, -((weekday(start) + 6) % 7) + i * 7 * interval);
      if (monday > end) break;
      const wds = byday.length ? byday.map((b) => b.wd) : [weekday(start)];
      wds.map((wd) => addDays(monday, (wd + 6) % 7)).sort().forEach(push);
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      const months = freq === 'MONTHLY' ? i * interval : i * 12 * interval;
      const total = sy * 12 + (sm - 1) + months;
      const y = Math.floor(total / 12), m = (total % 12) + 1;
      if (isoOf(y, m, 1) > end) break;
      const cands: string[] = [];
      if (byday.length && (freq === 'MONTHLY' || r.BYMONTH)) byday.forEach((b) => { if (b.n) { const d = nthWeekday(y, m, b.wd, b.n); if (d) cands.push(d); } else for (let d = 1; d <= daysInMonth(y, m); d++) if (weekday(isoOf(y, m, d)) === b.wd) cands.push(isoOf(y, m, d)); });
      else if (bymd.length) bymd.forEach((d) => { const day = d > 0 ? d : daysInMonth(y, m) + d + 1; if (day >= 1 && day <= daysInMonth(y, m)) cands.push(isoOf(y, m, day)); });
      else if (sd <= daysInMonth(y, m)) cands.push(isoOf(y, m, sd)); // 31. bzw. 29.02. fällt in kürzeren Monaten/Jahren aus
      cands.sort().forEach(push);
    } else {
      push(start);
      break;
    }
  }
  return out;
}

/** Abo-Kalender (ICS) einlesen: Serien aufgelöst, abgesagte Termine weggelassen, nur Termine im Zeitraum */
export function parseIcsFeed(text: string, calId: string, from: string, to: string): CalendarEvent[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1).map((b) => props(b.split('END:VEVENT')[0]));
  const out: CalendarEvent[] = [];
  // geänderte Einzeltermine einer Serie: UID + ursprünglicher Tag
  const overridden = new Set<string>();
  for (const p of blocks) {
    const rid = p.get('RECURRENCE-ID')?.[0];
    const uidv = p.get('UID')?.[0]?.value ?? '';
    if (rid) { const s = parseIcsTime(rid.value, rid.params); if (s) overridden.add(`${uidv}|${s.date}`); }
  }
  for (const p of blocks) {
    if (/CANCELLED/i.test(p.get('STATUS')?.[0]?.value ?? '')) continue;
    const ds = p.get('DTSTART')?.[0];
    if (!ds) continue;
    const start = parseIcsTime(ds.value, ds.params);
    if (!start) continue;
    const de = p.get('DTEND')?.[0];
    let end = de ? parseIcsTime(de.value, de.params) : null;
    const dur = p.get('DURATION')?.[0]?.value.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/);
    if (!end && dur && start.time) {
      const mins = (+(dur[1] ?? 0) * 7 + +(dur[2] ?? 0)) * 1440 + +(dur[3] ?? 0) * 60 + +(dur[4] ?? 0);
      const [h, mi] = start.time.split(':').map(Number);
      const t = h * 60 + mi + mins;
      end = { date: addDays(start.date, Math.floor(t / 1440)), time: `${pad(Math.floor((t % 1440) / 60))}:${pad(t % 60)}` };
    } else if (!end && dur && !start.time) end = { date: addDays(start.date, +(dur[1] ?? 0) * 7 + +(dur[2] ?? 1)) };
    if (!end) end = start.time ? start : { date: addDays(start.date, 1) };
    // ganztägig: DTEND ist der Folgetag
    let endDate = end.date;
    if (!start.time && endDate > start.date) endDate = addDays(endDate, -1);
    if (endDate < start.date) endDate = start.date;
    const span = daysBetween(start.date, endDate);
    const uidv = p.get('UID')?.[0]?.value ?? `${start.date}-${out.length}`;
    const rid = p.get('RECURRENCE-ID')?.[0];
    const rule = p.get('RRULE')?.[0]?.value;
    const ex = new Set((p.get('EXDATE') ?? []).flatMap((x) => x.value.split(',').map((v) => parseIcsTime(v, x.params)?.date).filter(Boolean) as string[]));
    const starts = rule && !rid ? expandRrule(rule, start.date, to).filter((d) => !ex.has(d) && !overridden.has(`${uidv}|${d}`)) : [start.date];
    const title = unescapeIcs(p.get('SUMMARY')?.[0]?.value.trim() || 'Termin');
    const location = p.get('LOCATION')?.[0]?.value.trim();
    const notes = p.get('DESCRIPTION')?.[0]?.value.trim();
    for (const d of starts) {
      const ed = addDays(d, span);
      if (ed < from || d > to) continue;
      out.push({
        id: `${extPrefix(calId)}${uidv.replace(/[^\w.@-]/g, '').slice(0, 80)}-${d}${rid ? '-r' : ''}`,
        type: 'privat', title, startDate: d, endDate: ed,
        ...(start.time ? { startTime: start.time, endTime: end.time ?? start.time } : {}),
        ...(location ? { location: unescapeIcs(location) } : {}),
        ...(notes ? { notes: unescapeIcs(notes) } : {}),
        ext: { cal: calId },
      });
    }
  }
  // gleiche ID (doppelte Einträge im Feed) nur einmal
  return [...new Map(out.map((e) => [e.id, e])).values()];
}

// ---------- Google Kalender (API) ----------

export interface GoogleEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

function gTime(x: { date?: string; dateTime?: string } | undefined): Stamp | null {
  if (!x) return null;
  if (x.date) return { date: x.date };
  if (!x.dateTime) return null;
  const d = new Date(x.dateTime);
  if (isNaN(d.getTime())) return null;
  return { date: toISODate(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

export function googleToEvents(items: GoogleEvent[], calId: string): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const g of items) {
    if (g.status === 'cancelled') continue;
    const s = gTime(g.start);
    if (!s) continue;
    const e = gTime(g.end) ?? s;
    let endDate = e.date;
    if (!s.time && endDate > s.date) endDate = addDays(endDate, -1);
    if (endDate < s.date) endDate = s.date;
    out.push({
      id: `${extPrefix(calId)}${g.id.replace(/[^\w.@-]/g, '').slice(0, 100)}`,
      type: 'privat', title: g.summary?.trim() || 'Termin', startDate: s.date, endDate,
      ...(s.time ? { startTime: s.time, endTime: e.time ?? s.time } : {}),
      ...(g.location ? { location: g.location } : {}),
      ...(g.description ? { notes: g.description.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '') } : {}),
      ext: { cal: calId },
    });
  }
  return out;
}
