/** Startseite: welche Bausteine angezeigt werden und in welcher Reihenfolge (nur auf diesem Gerät) */

/** kpi = kleine Kennzahl in der Kennzahlen-Reihe, half = Karte im Raster, full = volle Breite */
export type WidgetLayout = 'kpi' | 'half' | 'full';

export const HOME_WIDGETS = {
  kpiWeek: { title: 'Diese Woche', sub: 'Gearbeitete Stunden gegen Soll', layout: 'kpi', on: true },
  kpiBalance: { title: 'Gleitzeitkonto', sub: 'Aktueller Stand', layout: 'kpi', on: true },
  kpiVacation: { title: 'Urlaub', sub: 'Resturlaub im laufenden Jahr', layout: 'kpi', on: true },
  kpiEvents: { title: 'Termine', sub: 'Anzahl in den nächsten 14 Tagen', layout: 'kpi', on: true },
  kpiTrips: { title: 'Reisen', sub: 'Anzahl anstehender Reisen', layout: 'kpi', on: true },
  docAlerts: { title: 'Hinweise Reisedokumente', sub: 'Pass, Visum, Impfungen (nur wenn etwas fällig ist)', layout: 'full', on: true },
  fsm: { title: 'FSM-Einsätze', sub: 'Nur wenn FSM eingerichtet ist', layout: 'full', on: true },
  confluence: { title: 'Confluence', sub: 'Wissensdatenbank durchsuchen', layout: 'half', on: true },
  muknows: { title: 'MuKnows', sub: 'Firmen-KI fragen', layout: 'half', on: true },
  copilot: { title: 'Copilot', sub: 'Microsoft Copilot fragen', layout: 'half', on: true },
  onedrive: { title: 'OneDrive', sub: 'Eigene Dateien durchsuchen', layout: 'half', on: true },
  msb: { title: 'Machine Software Board', sub: 'Maschinensoftware suchen', layout: 'half', on: true },
  docSearch: { title: 'Dokumente', sub: 'Schaltpläne und Zeichnungen suchen', layout: 'half', on: true },
  calendar: { title: 'Nächste 14 Tage', sub: 'Anstehende Termine', layout: 'half', on: true },
  reports: { title: 'Zuletzt bearbeitet', sub: 'Letzte Serviceberichte', layout: 'half', on: true },
  trips: { title: 'Anstehende Reisen', sub: 'Nur wenn Reisen geplant sind', layout: 'half', on: true },
  miles: { title: 'Miles & More', sub: 'Servicekarte', layout: 'half', on: false },
  cards: { title: 'Weitere Karten', sub: 'Kreditkarten, Hotel- und Mitgliedskarten', layout: 'half', on: false },
  quick: { title: 'Schnellzugriff', sub: 'Eigene Links und Bereiche', layout: 'half', on: true },
} as const satisfies Record<string, { title: string; sub: string; layout: WidgetLayout; on: boolean }>;

export type HomeWidgetId = keyof typeof HOME_WIDGETS;
export interface HomeWidget { id: HomeWidgetId; on: boolean }

const IDS = Object.keys(HOME_WIDGETS) as HomeWidgetId[];

export const defaultHome = (): HomeWidget[] => IDS.map((id) => ({ id, on: HOME_WIDGETS[id].on }));

/** Gespeicherte Auswahl bereinigen: Unbekanntes und Doppeltes fällt weg, neue Bausteine kommen an ihre Standardstelle */
export function homeWidgets(saved: HomeWidget[] | undefined): HomeWidget[] {
  if (!saved) return defaultHome();
  const seen = new Set<string>();
  const list = saved.filter((w) => w && w.id in HOME_WIDGETS && !seen.has(w.id) && seen.add(w.id)).map((w) => ({ id: w.id, on: !!w.on }));
  IDS.forEach((id, i) => {
    if (seen.has(id)) return;
    const prev = IDS.slice(0, i).reverse().find((p) => seen.has(p));
    list.splice(prev ? list.findIndex((w) => w.id === prev) + 1 : 0, 0, { id, on: HOME_WIDGETS[id].on });
    seen.add(id);
  });
  return list;
}

export const moveWidget = (list: HomeWidget[], i: number, d: -1 | 1): HomeWidget[] => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const n = [...list]; [n[i], n[j]] = [n[j], n[i]];
  return n;
};

/** Sichtbare Bausteine in Gruppen gleicher Art: Kennzahlen bilden eine Reihe, Karten ein Raster */
export function groupWidgets(list: HomeWidget[]): { layout: WidgetLayout; ids: HomeWidgetId[] }[] {
  const out: { layout: WidgetLayout; ids: HomeWidgetId[] }[] = [];
  for (const w of list) {
    if (!w.on) continue;
    const layout = HOME_WIDGETS[w.id].layout;
    const last = out[out.length - 1];
    if (last && last.layout === layout && layout !== 'full') last.ids.push(w.id);
    else out.push({ layout, ids: [w.id] });
  }
  return out;
}
