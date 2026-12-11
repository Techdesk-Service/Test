import { toPlainText } from './templates';
import type { NumberedItem, ReportProblem, ServiceReport } from './types';
import { T } from './reportI18n';

export const M = '[___]';
const v = (s?: string) => (s && s.trim() ? s.trim() : M);
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Geschätzte Zeilenzahl eines Textes bei cpl Zeichen pro Zeile (Absatzabstände als Drittelzeile) */
export function textLines(text: string, cpl: number): number {
  return text.trim().split('\n').reduce((n, l) => n + (l.trim() ? Math.ceil(l.length / cpl) : 0.35), 0);
}

/** Text in Stücke teilen, die auf eine Seite passen (erstes Stück first Zeilen, weitere max Zeilen); bricht an Zeilen, notfalls an Wörtern */
export function chunkText(text: string, cpl: number, first: number, max: number): string[] {
  const out: string[] = [];
  let cur: string[] = [], used = 0, limit = Math.max(3, first);
  const flush = () => { while (cur.length && !cur[cur.length - 1].trim()) cur.pop(); if (cur.length) out.push(cur.join('\n')); cur = []; used = 0; limit = Math.max(3, max); };
  for (const line of text.trim().split('\n')) {
    let rest = line;
    for (;;) {
      const need = rest.trim() ? Math.ceil(rest.length / cpl) : 0.35;
      if (used + need <= limit) { if (cur.length || rest.trim()) cur.push(rest); used += need; break; }
      const free = Math.floor(limit - used);
      if (free < 1) { flush(); continue; }
      // Zeile an einer Wortgrenze teilen
      const cut = rest.lastIndexOf(' ', free * cpl);
      const at = cut > 0 ? cut : free * cpl;
      cur.push(rest.slice(0, at)); rest = rest.slice(at).trimStart();
      flush();
    }
  }
  flush();
  return out.length ? out : [''];
}

export function emptyReport(id: string, technician = ''): ServiceReport {
  const now = new Date().toISOString();
  return {
    id, createdAt: now, updatedAt: now, topic: '', servicePeriod: '', customer: '', site: '', equipment: '',
    machineNumbers: '', projectNumber: '', technicians: technician, assignmentType: '', initialSituation: '',
    findings: [{ title: '', text: '' }], recommendations: [], conclusion: '', openItems: [], problems: [],
  };
}

const filled = (items: NumberedItem[]) => items.filter((i) => i.title.trim() || i.text.trim() || (i.photos?.length ?? 0) > 0);

/** gefüllte Probleme */
export const problemsOf = (r: ServiceReport): ReportProblem[] =>
  r.noProblem ? [] : (r.problems ?? []).filter((p) => p.problem.trim() || p.cause.trim() || p.solution.trim() || p.measures.trim() || (p.photos?.length ?? 0) > 0);

/** Felder, die im Bericht noch fehlen (werden im FSM-Text als [___] markiert) – Pflichtfelder wie in der FSM-Checkliste */
export function missingFields(r: ServiceReport): string[] {
  const t = T(r.lang);
  const out: string[] = [];
  const req: [keyof ServiceReport, string][] = [
    ['servicePeriod', t.servicePeriod], ['customer', t.customer],
    ['projectNumber', t.projectNo], ['machineNumbers', t.machineNos], ['technicians', t.technicians],
  ];
  for (const [k, label] of req) if (!String(r[k] ?? '').trim()) out.push(label);
  const f = filled(r.findings);
  if (f.length === 0) out.push(t.work);
  f.forEach((x, i) => { if (!x.text.trim() && !x.title.trim()) out.push(`${t.work} ${i + 1}`); });
  if (!r.noFurtherMeasures && filled(r.recommendations).length === 0) out.push(t.further);
  if (!r.noCounter) {
    if (!/^\d+$/.test((r.operatingHours ?? '').trim())) out.push(t.hours);
    if (!/^\d+$/.test((r.machineCycles ?? '').trim())) out.push(t.cycles);
  }
  if (!r.safetyOk) out.push(t.step2);
  if (!r.noProblem) {
    const ps = problemsOf(r);
    if (ps.length === 0) out.push(t.problem);
    ps.forEach((x, i) => {
      if (!x.problem.trim()) out.push(`${t.problem} ${i + 1}`);
      if (!x.solution.trim() && !x.measures.trim()) out.push(`${t.problem} ${i + 1}: ${t.solution} / ${t.problemMeasures}`);
    });
  }
  return out;
}

export interface FsmField { label: string; text: string; check?: boolean; required?: boolean }
export interface FsmSection { step: string; title: string; fields: FsmField[] }

const joinItems = (items: NumberedItem[]) =>
  items.map((x, i) => [`${i + 1}. ${x.title.trim()}`.trim(), x.text.trim()].filter((l) => l && l !== `${i + 1}.`).join('\n') || `${i + 1}. ${M}`).join('\n\n');

/** Aufbau wie die FSM-Checkliste: jedes Feld einzeln zum Kopieren */
export function fsmSections(r: ServiceReport): FsmSection[] {
  const t = T(r.lang);
  const f = filled(r.findings), rec = filled(r.recommendations);
  const s1: FsmSection = { step: '1', title: t.step1, fields: [
    { label: t.arrival, text: r.initialSituation.trim() },
    ...((r.status ?? '').trim() ? [{ label: t.status, text: r.status!.trim() }] : []),
    { label: t.work, text: f.length ? joinItems(f) : M, required: true },
    { label: t.noFurther, text: r.noFurtherMeasures ? t.yes : '', check: true },
    ...(r.noFurtherMeasures ? [] : [{ label: t.further, text: rec.length ? joinItems(rec) : M, required: true }]),
    { label: t.helpdesk, text: (r.helpdeskInfo ?? '').trim() },
  ] };
  const s11: FsmSection = { step: '1.1', title: t.step11, fields: [{ label: t.noProblem, text: r.noProblem ? t.yes : '', check: true }] };
  if (!r.noProblem) {
    const ps = problemsOf(r);
    (ps.length ? ps : [{ problem: '', cause: '', solution: '', measures: '' }]).forEach((p, i) => {
      const n = ps.length > 1 ? ` ${i + 1}` : '';
      s11.fields.push(
        { label: t.problem + n, text: v(p.problem), required: true },
        { label: t.cause + n, text: p.cause.trim() },
        { label: t.solution + n, text: p.solution.trim() || (p.measures.trim() ? '' : M) },
        { label: t.problemMeasures + n, text: p.measures.trim() },
      );
    });
  }
  const s12: FsmSection = { step: '1.2', title: t.step12, fields: [{ label: t.noCounter, text: r.noCounter ? t.yes : '', check: true },
    ...(r.noCounter ? [] : [{ label: t.hours, text: v(r.operatingHours), required: true }, { label: t.cycles, text: v(r.machineCycles), required: true }])] };
  const s2: FsmSection = { step: '2', title: t.step2, fields: [
    { label: t.safetyShort, text: r.safetyOk === 'ja' ? t.yes : r.safetyOk === 'nein' ? t.no : M, required: true },
    { label: t.remarks, text: (r.customerRemarks ?? '').trim() },
  ] };
  return [s1, s11, s12, s2];
}

/** Plain text für SAP FSM: keine Tabellen, keine Markdown-Zeichen, Überschriften in GROSSBUCHSTABEN */
export function fsmText(r: ServiceReport): string {
  const t = T(r.lang);
  const L: string[] = [];
  L.push(t.report.toUpperCase() + (r.topic.trim() ? ' - ' + r.topic.trim().toUpperCase() : ''), '');
  L.push(t.general.toUpperCase());
  L.push(`${t.servicePeriod}: ${v(r.servicePeriod)}`);
  L.push(r.site.trim() ? `${t.customerSite}: ${v(r.customer)} / ${r.site.trim()}` : `${t.customer}: ${v(r.customer)}`);
  if (r.equipment.trim()) L.push(`${t.equipment}: ${r.equipment.trim()}`);
  L.push(`${t.projectNo}: ${v(r.projectNumber ?? '')}`);
  L.push(`${t.machineNos}: ${v(r.machineNumbers)}`);
  L.push(`${t.technicians}: ${v(r.technicians)}`);
  if (r.assignmentType.trim()) L.push(`${t.assignment}: ${r.assignmentType.trim()}`);
  L.push('');
  for (const sec of fsmSections(r)) {
    L.push(`${sec.step} ${sec.title.toUpperCase()}`);
    for (const fl of sec.fields) {
      if (fl.check) { if (fl.text) L.push(`${fl.label}: ${fl.text}`); continue; }
      if (!fl.text) continue;
      L.push(`${fl.label}:`, fl.text, '');
    }
    if (L[L.length - 1] !== '') L.push('');
  }
  const open = r.openItems.filter((o) => o.trim());
  if (r.conclusion.trim() || open.length) {
    L.push(t.conclusion.toUpperCase());
    if (r.conclusion.trim()) L.push(r.conclusion.trim());
    if (open.length) L.push('', `${t.openItems}:`, ...open.map((o) => `- ${o.trim()}`));
  }
  while (L[L.length - 1] === '') L.pop();
  return toPlainText(L.join('\n'));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const paras = (s: string) => esc(v(s)).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

export interface Branding { companyName: string; logoDataUrl?: string }

/** Kunden-Version als druckfertiges HTML (A4). Über „Drucken → Als PDF speichern“ wird daraus die PDF. */
export function customerHtml(r: ServiceReport, b: Branding, summary = r.summary): string {
  return `<!doctype html><html lang="${r.lang ?? 'en'}"><head><meta charset="utf-8"><title>${fileName(r)}</title><style>${REPORT_CSS}</style></head><body>${reportPages(r, b, summary)}</body></html>`;
}

export function fileName(r: ServiceReport, ext = ''): string {
  const clean = (x: string) => x.trim().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
  const date = (r.departure || r.arrival) ? (r.departure || r.arrival)!.split('-').reverse().join('.') : new Date().toLocaleDateString('de-DE');
  return [T(r.lang).fileReport.replace(/ /g, '_'), clean(r.customer || 'Customer'), clean(r.site), date].filter(Boolean).join('_') + ext;
}

/** Nur die Seiten (ohne <html>) – für Vorschau und Druck innerhalb der App */
export function reportPages(r: ServiceReport, b: Branding, summary = r.summary): string {
  const t = T(r.lang);
  const logo = (h: string, size: string) => b.logoDataUrl
    ? `<img src="${b.logoDataUrl}" alt="${esc(b.companyName)}" style="height:${h};width:auto;display:block">`
    : `<span class="logo" style="font-size:${size}">${esc(b.companyName || 'SERVICE')}</span>`;
  const dateLabel = v(r.servicePeriod);
  let page = 1;
  const footer = () => `<div class="footer">${logo('4.6mm', '8.5pt')}<span>${esc(v(r.customer))} · ${t.report} ${esc(dateLabel)}</span><span>${++page}</span></div>`;
  const shell = (inner: string) => `<section class="page"><div class="topstripe"></div><div class="content">${inner}</div>${footer()}</section>`;
  const sec = (n: string, title: string) => `<div class="section"><span class="n">${n}</span><h2>${title}</h2></div>`;

  // Titel: Thema, sonst Einsatzart, sonst „Servicebericht“; Untertitel nur, wenn etwas darin steht
  const coverTitle = r.topic.trim() || r.assignmentType.trim() || t.report;
  const coverSub = r.topic.trim() && r.assignmentType.trim() && r.assignmentType.trim() !== r.topic.trim() ? r.assignmentType.trim() : '';
  const cover = `<section class="page"><div class="cover-left">${logo('12mm', '15pt')}
    <div class="kicker">${t.report}</div><h1 class="cover-title">${esc(coverTitle)}</h1>
    ${coverSub ? `<div class="cover-sub">${esc(coverSub)}</div>` : ''}<div class="cover-bar"></div>
    <div class="cover-foot">${t.confidential} ${esc(v(r.customer))}</div></div>
    <div class="cover-right"><div class="meta">
    ${[[t.customer, r.customer], [t.site, r.site], [t.projectNo, r.projectNumber ?? ''], [t.machineNo, r.machineNumbers], [t.serviceDate, r.servicePeriod], [t.technician, r.technicians]]
      .filter(([, x]) => x.trim()).map(([k, x]) => `<div><span>${k}</span><b>${esc(x.trim())}</b></div>`).join('')}
    </div></div></section>`;

  let no = 0;
  const N = () => pad2(++no);
  // Höhen in mm grob geschätzt, damit lange Texte auf die nächste Seite umbrechen statt in die Fußzeile zu laufen
  const BUDGET = 248, LINE = 5.1, SEC = 13, PADC = 14.5;
  const pagesOf = (blocks: { html: string; h: number; head?: string }[]) => {
    const out: string[] = [];
    let cur = '', used = 0;
    for (const b of blocks) {
      if (cur && used + b.h > BUDGET) { out.push(shell(cur)); cur = b.head ?? ''; used = b.head ? SEC : 0; }
      cur += b.html; used += b.h;
    }
    if (cur) out.push(shell(cur));
    return out;
  };

  const sum = summary && (summary.problem || summary.cause || summary.result)
    ? sec(N(), t.summary) + `<div class="grid3">${[[t.problem, summary.problem], [t.cause, summary.cause], [t.result, summary.result]]
      .map(([k, x]) => `<div class="card"><h3>${k}</h3>${paras(x)}</div>`).join('')}</div>` : '';
  const sumH = sum ? SEC + 6 + PADC + 7 + Math.max(...[summary!.problem, summary!.cause, summary!.result].map((x) => textLines(x ?? '', 24))) * LINE : 0;
  // Leere Kopffelder (Standort, Maschine, Einsatzart …) erscheinen nicht
  const rows = [[t.servicePeriod, r.servicePeriod], [t.customer, r.customer], [t.site, r.site], [t.equipment, r.equipment],
    [t.projectNo, r.projectNumber ?? ''], [t.machineNos, r.machineNumbers], [t.technicians, r.technicians], [t.assignment, r.assignmentType],
    ...(r.noCounter ? [] : [[t.hours, r.operatingHours ?? ''], [t.cycles, r.machineCycles ?? '']])].filter(([, x]) => x.trim());
  const info = rows.map(([k, x]) => `<tr><td>${k}</td><td>${esc(x.trim())}</td></tr>`).join('');
  const blocks2: { html: string; h: number; head?: string }[] = [{ html: sum + sec(N(), t.general) + `<div class="card"><table class="info">${info}</table></div>`, h: sumH + SEC + PADC + rows.length * 9.5 }];
  for (const [label, body] of [[t.arrival, r.initialSituation], [t.status, r.status ?? '']] as [string, string][]) {
    if (!body.trim()) continue;
    const n = N();
    const used = blocks2.reduce((a, b) => a + b.h, 0) % BUDGET;
    const first = Math.floor((BUDGET - used - SEC - PADC) / LINE);
    const parts = chunkText(body, 84, first >= 5 ? first : Math.floor((BUDGET - SEC - PADC) / LINE), Math.floor((BUDGET - SEC - PADC) / LINE));
    parts.forEach((x, i) => {
      const head = sec(n, label + (i ? ' ' + t.cont : ''));
      blocks2.push({ html: head + `<div class="card">${paras(x)}</div>`, h: SEC + PADC + textLines(x, 84) * LINE });
    });
  }
  const page2 = pagesOf(blocks2).join('');

  // Karte mit Nummer, Text und Fotos (Hauptfoto rechts, weitere als Reihe darunter)
  const photoCard = (num: number, title: string, bodyHtml: string, photos: string[]) => {
    const ph = photos.filter(Boolean);
    const extra = ph.slice(1);
    const body = `<div><h4>${esc(v(title))}</h4>${bodyHtml}${extra.length ? `<div class="photo-row">${extra.map((p) => `<div class="photo sm"><img src="${p}" alt=""></div>`).join('')}</div>` : ''}</div>`;
    return ph.length
      ? `<div class="card finding"><span class="num">${pad2(num)}</span>${body}<div class="photo"><img src="${ph[0]}" alt=""></div></div>`
      : `<div class="card finding" style="grid-template-columns:13mm 1fr"><span class="num">${pad2(num)}</span>${body}</div>`;
  };
  const cardH = (title: string, lines: number, photos: string[]) => {
    const ph = photos.filter(Boolean);
    return PADC + textLines(title || ' ', 60) * 7.5 + Math.max(lines * LINE, ph.length ? 40 - 7.5 : 0) + (ph.length > 1 ? 33 : 0);
  };
  /** Liste auf Seiten verteilen; zu lange Texte werden auf mehrere Karten (gleiche Nummer, „Forts.“) aufgeteilt */
  const paged = <X,>(list: X[], title: string, card: (x: X, i: number) => { title: string; text?: string; extraHtml?: string; extraLines?: number; photos: string[] }) => {
    if (!list.length) return [] as string[];
    const n0 = N();
    const blocks: { html: string; h: number; head?: string }[] = [];
    const room = BUDGET - SEC - PADC - 7.5;
    list.forEach((x, i) => {
      const c = card(x, i);
      const cpl = c.photos.filter(Boolean).length ? 40 : 76;
      const parts = c.text?.trim() ? chunkText(c.text, cpl, Math.floor((room - (c.photos.length > 1 ? 33 : 0)) / LINE), Math.floor(room / LINE)) : [''];
      parts.forEach((txt, k) => {
        const photos = k ? [] : c.photos;
        const last = k === parts.length - 1;
        const html = photoCard(i + 1, c.title + (k ? ' ' + t.cont : ''), (txt.trim() ? paras(txt) : '') + (last ? c.extraHtml ?? '' : ''), photos);
        blocks.push({ html, h: cardH(c.title, textLines(txt, photos.length ? 40 : 76) + (last ? c.extraLines ?? 0 : 0), photos) });
      });
    });
    blocks[0].html = sec(n0, title) + blocks[0].html;
    blocks[0].h += SEC;
    blocks.forEach((b, i) => { if (i) b.head = sec(n0, title + ' ' + t.cont); });
    return pagesOf(blocks);
  };
  const work = paged(filled(r.findings), t.work, (x) => ({ title: x.title, text: x.text, photos: x.photos ?? [] }));
  const ps = problemsOf(r);
  const row = (k: string, x: string) => (x.trim() ? `<h3 style="margin-top:2.4mm">${k}</h3>${paras(x)}` : '');
  const rowLines = (x: string) => (x.trim() ? 1.6 + textLines(x, 40) : 0);
  const problems = r.noProblem
    ? [shell(sec(N(), t.step11) + `<div class="card"><p>${t.noProblemText}</p></div>`)]
    : paged(ps, t.step11, (x) => ({ title: x.problem, extraHtml: row(t.cause, x.cause) + row(t.solution, x.solution) + row(t.problemMeasures, x.measures),
      extraLines: rowLines(x.cause) + rowLines(x.solution) + rowLines(x.measures), photos: x.photos ?? [] }));

  const recs = filled(r.recommendations);
  const open = r.openItems.filter((o) => o.trim());
  const lastBlocks: { html: string; h: number; head?: string }[] = [];
  if (r.noFurtherMeasures) lastBlocks.push({ html: sec(N(), t.further) + `<div class="card"><p>${t.noFurtherText}</p></div>`, h: SEC + PADC + 2 * LINE });
  else if (recs.length) {
    const n = N();
    recs.forEach((x, i) => lastBlocks.push({
      html: (i ? '' : sec(n, t.further)) + `<div class="card rec"><span class="num">${pad2(i + 1)}</span><div><h4>${esc(v(x.title))}</h4>${x.text.trim() ? paras(x.text) : ''}</div></div>`,
      h: (i ? 0 : SEC) + PADC + 7.5 + textLines(x.text, 76) * LINE, head: sec(n, t.further + ' ' + t.cont),
    }));
  }
  if (r.safetyOk || (r.customerRemarks ?? '').trim()) lastBlocks.push({
    html: sec(N(), t.step2) + `<div class="card"><h3>${t.safetyShort}</h3><p><b>${r.safetyOk === 'ja' ? t.yes : r.safetyOk === 'nein' ? t.no : M}</b></p>${(r.customerRemarks ?? '').trim() ? `<h3 style="margin-top:4mm">${t.remarks}</h3>${paras(r.customerRemarks!)}` : ''}</div>`,
    h: SEC + PADC + 6 + LINE + ((r.customerRemarks ?? '').trim() ? 10 + textLines(r.customerRemarks!, 84) * LINE : 0),
  });
  const sign = `<div class="sign"><div>${t.signTech}</div><div>${t.signCustomer}</div></div>`;
  // Unterschriften wie bisher in der letzten Karte (Abschluss), sonst in einer eigenen Karte
  lastBlocks.push(r.conclusion.trim() || open.length
    ? { html: sec(N(), t.conclusion) + `<div class="card">${r.conclusion.trim() ? `<p><b>${esc(r.conclusion.trim())}</b></p>` : ''}${open.length ? `<h3 style="margin-top:4mm">${t.openItems}</h3><ul class="open">${open.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
    ${sign}</div>`, h: SEC + PADC + textLines(r.conclusion, 84) * LINE + (open.length ? 10 + open.reduce((a, o) => a + textLines(o, 80), 0) * 6.4 : 0) + 22 }
    : { html: `<div class="card">${sign}</div>`, h: PADC + 22 });
  const last = pagesOf(lastBlocks).join('');

  return `${cover}${page2}${work.join('')}${problems.join('')}${last}`;
}

export const REPORT_CSS = `@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
:root { --navy:#1E2B50; --bg:#F5F6F9; --card:#FDFDFE; --accent:#3B82C4; --sub:#2B6CB0; --text:#4A5064; --muted:#5F6370; --line:#E1E4EC; }
body { font-family:'Inter',Arial,sans-serif; color:var(--text); font-size:9.6pt; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.page { width:210mm; height:297mm; position:relative; overflow:hidden; background:var(--bg); page-break-after:always; }
.page:last-child { page-break-after:auto; }
.logo { font-weight:800; letter-spacing:.14em; color:var(--navy); font-size:15pt; }
.cover-left { position:absolute; left:0; top:0; width:118mm; height:100%; padding:22mm 14mm 20mm 20mm; display:flex; flex-direction:column; }
.cover-right { position:absolute; right:0; top:0; width:92mm; height:100%; background:linear-gradient(160deg,#2A3B6B 0%,#1E2B50 45%,#141D38 100%); }
.cover-right::before { content:''; position:absolute; left:0; top:0; width:3.2mm; height:100%; background:linear-gradient(180deg,#8EC1EA,#3B82C4); }
.cover-right .meta { position:absolute; left:14mm; right:12mm; bottom:22mm; color:#DCE3F0; }
.cover-right .meta div { margin-bottom:5mm; }
.cover-right .meta span { display:block; font-size:7pt; letter-spacing:.14em; text-transform:uppercase; color:#8EC1EA; margin-bottom:.8mm; }
.cover-right .meta b { font-weight:600; font-size:10.5pt; color:#fff; }
.kicker { margin-top:auto; font-size:8pt; font-weight:700; letter-spacing:.22em; color:var(--sub); text-transform:uppercase; }
.cover-title { font-size:30pt; line-height:1.08; font-weight:800; color:var(--navy); margin:5mm 0 6mm; }
.cover-sub { font-size:12pt; color:var(--muted); }
.cover-bar { width:22mm; height:1.6mm; background:var(--accent); margin:9mm 0 0; }
.cover-foot { margin-top:38mm; font-size:8pt; color:var(--muted); }
.content { padding:17mm 16mm 22mm; }
.topstripe { position:absolute; top:0; left:0; right:0; height:2.2mm; background:var(--navy); }
.section { display:flex; align-items:baseline; gap:3.5mm; margin:0 0 4.5mm; }
.section .n { font-size:22pt; font-weight:800; color:var(--accent); line-height:1; }
.section h2 { font-size:15pt; color:var(--navy); font-weight:700; }
.card { background:var(--card); border-radius:2.2mm; border-left:1.4mm solid var(--navy); box-shadow:0 .4mm 1.6mm rgba(30,43,80,.08); padding:5mm 6mm; margin-bottom:4.2mm; break-inside:avoid; }
.card h3 { font-size:8pt; text-transform:uppercase; letter-spacing:.12em; color:var(--sub); font-weight:700; margin-bottom:1.6mm; }
.card p + p { margin-top:1.6mm; }
.grid3 { display:grid; grid-template-columns:1fr 1fr 1fr; gap:4.2mm; margin-bottom:7mm; }
.grid3 .card { margin:0; }
table.info { width:100%; border-collapse:collapse; }
table.info td { padding:2.2mm 0; border-bottom:.25mm solid var(--line); vertical-align:top; }
table.info tr:last-child td { border-bottom:none; }
table.info td:first-child { width:48mm; color:var(--muted); font-size:8.6pt; }
table.info td:last-child { color:var(--navy); font-weight:500; }
.finding { display:grid; grid-template-columns:13mm 1fr 58mm; gap:5mm; align-items:start; }
.finding .num, .rec .num { font-size:20pt; font-weight:800; color:var(--accent); line-height:1; }
.finding h4, .rec h4 { font-size:11pt; color:var(--navy); margin-bottom:1.4mm; }
.photo { height:40mm; border-radius:1.6mm; background:#EEF1F6; overflow:hidden; }
.photo img { width:100%; height:100%; object-fit:cover; display:block; }
.photo-row { display:grid; grid-template-columns:repeat(3, 1fr); gap:3mm; margin-top:3mm; }
.photo.sm { height:30mm; }
.rec { display:grid; grid-template-columns:13mm 1fr; gap:5mm; }
ul.open { list-style:none; }
ul.open li { padding-left:5mm; position:relative; margin-top:1.2mm; }
ul.open li::before { content:''; position:absolute; left:0; top:2mm; width:1.6mm; height:1.6mm; background:var(--accent); border-radius:50%; }
.sign { display:grid; grid-template-columns:1fr 1fr; gap:10mm; }
.sign div { border-top:.3mm solid var(--navy); padding-top:1.6mm; font-size:8pt; color:var(--muted); margin-top:14mm; }
.footer { position:absolute; left:16mm; right:16mm; bottom:9mm; display:flex; justify-content:space-between; align-items:center; font-size:7.5pt; color:var(--muted); border-top:.25mm solid var(--line); padding-top:3mm; }
.footer .logo { font-size:8.5pt; }`;

/** CSS der Vorlage auf einen Container begrenzen (für Vorschau/Druck innerhalb der App) */
export function scopedReportCss(scope: string): string {
  return REPORT_CSS.split('}').map((rule) => {
    const i = rule.indexOf('{');
    if (i < 0) return '';
    const sel = rule.slice(0, i).trim(), body = rule.slice(i);
    if (!sel || sel.startsWith('@page')) return '';
    const scoped = sel.split(',').map((x) => {
      const t = x.trim();
      if (t === ':root' || t === 'body') return scope;
      if (t === '*') return `${scope} *`;
      return `${scope} ${t}`;
    }).join(', ');
    return `${scoped} ${body}}`;
  }).join('\n');
}
