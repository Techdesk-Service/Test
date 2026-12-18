import { describe, expect, it } from 'vitest';
import { defaultHome, groupWidgets, homeWidgets, moveWidget, type HomeWidget } from './homeWidgets';

describe('Startseite anpassen', () => {
  it('Standard, wenn nichts gespeichert; Miles & More ist anfangs aus', () => {
    const l = homeWidgets(undefined);
    expect(l).toEqual(defaultHome());
    expect(l.find((w) => w.id === 'miles')?.on).toBe(false);
  });
  it('Unbekanntes und Doppeltes fällt weg, Fehlendes kommt an die Standardstelle', () => {
    const saved = [{ id: 'reports', on: false }, { id: 'gibtsnicht', on: true }, { id: 'reports', on: true }, { id: 'kpiWeek', on: true }] as unknown as HomeWidget[];
    const l = homeWidgets(saved);
    expect(l.length).toBe(defaultHome().length);
    expect(l.find((w) => w.id === 'reports')?.on).toBe(false);
    expect(l.findIndex((w) => w.id === 'kpiBalance')).toBe(l.findIndex((w) => w.id === 'kpiWeek') + 1);
    expect(l.findIndex((w) => w.id === 'trips')).toBe(l.findIndex((w) => w.id === 'reports') + 1);
  });
  it('verschieben', () => {
    const l = defaultHome();
    expect(moveWidget(l, 0, 1)[1].id).toBe(l[0].id);
    expect(moveWidget(l, 0, -1)).toBe(l);
  });
  it('gruppiert Kennzahlen und Karten, ausgeblendete fehlen', () => {
    const l: HomeWidget[] = [{ id: 'kpiWeek', on: true }, { id: 'kpiTrips', on: false }, { id: 'kpiBalance', on: true }, { id: 'calendar', on: true }, { id: 'fsm', on: true }, { id: 'docAlerts', on: true }, { id: 'kpiEvents', on: true }];
    expect(groupWidgets(l)).toEqual([
      { layout: 'kpi', ids: ['kpiWeek', 'kpiBalance'] },
      { layout: 'half', ids: ['calendar'] },
      { layout: 'full', ids: ['fsm'] },
      { layout: 'full', ids: ['docAlerts'] },
      { layout: 'kpi', ids: ['kpiEvents'] },
    ]);
  });
});
