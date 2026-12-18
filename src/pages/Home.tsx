import { Fragment, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { QuickAccess } from './QuickAccess';
import { DOC_KIND, docState, latestByDisease, stateText, tripDocIssues } from '../lib/traveldocs';
import { navigate } from '../App';
import { Icon } from '../icons';
import { FsmActivitiesCard } from './FsmParts';
import { ConfluenceCard, OneDriveCard } from './ConfluenceParts';
import { CopilotSearchCard, DocSearchCard, MsbSearchCard, MuKnowsSearchCard } from './ToolLinks';
import { db, saveSettings, useSettings } from '../db';
import { Modal } from '../components';
import { MilesCard } from './MilesCard';
import { MemberCards } from './MemberCards';
import { HOME_WIDGETS, defaultHome, groupWidgets, homeWidgets, moveWidget, type HomeWidget, type HomeWidgetId } from '../lib/homeWidgets';
import { addDays, formatDateDE, isoWeek, todayISO, weekday, weekdayShort } from '../lib/dates';
import { holidayName } from '../lib/holidays';
import { balanceDate, fmtHours, overtimeBalance, summarizeRange, vacationSummary, withCalendarVacation } from '../lib/time';
import { fmtDays } from './Time';
import { EVENT_TYPES, TIME_KINDS } from '../lib/types';
import { extColor, visibleEvents } from '../lib/extcal';
import { useExtAutoSync } from './ExtCalendars';

const greeting = () => { const h = new Date().getHours(); return h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'; };

export default function Home() {
  const s = useSettings();
  const today = todayISO();
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const in14 = addDays(today, 14);
  const allEvents = useLiveQuery(() => db.events.where('endDate').aboveOrEqual(today).filter((e) => e.startDate <= in14).sortBy('startDate'), [today]) ?? [];
  const events = visibleEvents(allEvents, s.extCalendars);
  useExtAutoSync();
  const rawTimes = useLiveQuery(() => db.times.toArray(), []) ?? [];
  const vacEvents = useLiveQuery(() => db.events.where('type').equals('urlaub').toArray(), []) ?? [];
  const times = withCalendarVacation(rawTimes, vacEvents);
  const trips = useLiveQuery(() => db.trips.where('departure').aboveOrEqual(today).limit(3).toArray(), [today]) ?? [];
  const reports = useLiveQuery(() => db.reports.orderBy('updatedAt').reverse().limit(5).toArray(), []) ?? [];

  const week = summarizeRange(monday, addDays(monday, 6), times, s);
  const balance = overtimeBalance(balanceDate(today, times), times, s);
  const todays = times.filter((t) => t.date === today);
  const holiday = holidayName(today, s.state);
  const vac = vacationSummary(Number(today.slice(0, 4)), rawTimes, vacEvents, s, today);
  const layout = homeWidgets(s.homeWidgets);
  const [customizing, setCustomizing] = useState(false);
  const pct = (n: number) => `${vac.entitlement > 0 ? Math.min(100, Math.max(0, (n / vac.entitlement) * 100)) : 0}%`;

  const widget: Record<HomeWidgetId, ReactNode> = {
    kpiWeek: <div className="kpi"><span className="kpi-ico"><Icon name="clock" /></span><span>Diese Woche</span><b>{fmtHours(week.worked, s)}</b>
      <div className="bar"><i style={{ width: `${Math.min(100, week.target ? (week.worked / week.target) * 100 : 0)}%` }} /></div><small>von {fmtHours(week.target, s)} Soll</small></div>,
    kpiBalance: <button className="kpi link" onClick={() => navigate('zeit', 'stand')}><span className="kpi-ico"><Icon name="trend" /></span><span>Gleitzeitkonto</span><b className={balance < 0 ? 'neg' : 'pos'}>{fmtHours(balance, s, true)}</b><small>Stand · antippen zum Anpassen</small></button>,
    kpiVacation: (
      <button className="kpi link" onClick={() => navigate('kalender', 'urlaub')} aria-label={`Urlaub: ${fmtDays(vac.remaining)} von ${fmtDays(vac.entitlement)} Tagen frei`}>
        <span className="kpi-ico"><Icon name="sun" /></span><span>Urlaub {today.slice(0, 4)}</span>
        <b className={vac.remaining < 0 ? 'neg' : ''}>{fmtDays(vac.remaining)}<small className="kpi-unit"> von {fmtDays(vac.entitlement)} frei</small></b>
        <div className="bar vacbar" title={`${fmtDays(vac.taken)} genommen · ${fmtDays(vac.planned)} verplant`}><i style={{ width: pct(vac.taken) }} /><i className="planned" style={{ width: pct(vac.planned) }} /></div>
        <small>{fmtDays(vac.planned)} verplant · {fmtDays(vac.taken)} genommen{vac.carryOver ? ` · inkl. ${fmtDays(vac.carryOver)} Übertrag` : ''}</small>
      </button>
    ),
    kpiEvents: <div className="kpi"><span className="kpi-ico"><Icon name="calendar" /></span><span>Termine</span><b>{events.length}</b><small>in den nächsten 14 Tagen</small></div>,
    kpiTrips: <div className="kpi"><span className="kpi-ico"><Icon name="plane" /></span><span>Reisen</span><b>{trips.length}</b><small>anstehend</small></div>,
    docAlerts: <DocAlerts />,
    fsm: <FsmActivitiesCard />,
    confluence: <ConfluenceCard />,
    muknows: <MuKnowsSearchCard />,
    copilot: <CopilotSearchCard />,
    onedrive: <OneDriveCard />,
    msb: <MsbSearchCard />,
    docSearch: <DocSearchCard />,
    calendar: (
      <section className="card home-cal">
        <div className="card-head"><h2>Nächste 14 Tage</h2><button className="btn ghost small" onClick={() => navigate('kalender')}>{events.length > 3 ? `Alle ${events.length}` : 'Kalender'} <Icon name="arrow" size={16} /></button></div>
        {events.length === 0 ? <p className="muted">Keine Termine.</p> : (
          <ul className="list">
            {events.slice(0, 3).map((e) => (
              <li key={e.id} onClick={() => navigate('kalender', e.startDate)}>
                <span className="dot" style={{ background: extColor(e, s.extCalendars) ?? EVENT_TYPES[e.type].color }} />
                <div><b>{e.title}</b><small>{formatDateDE(e.startDate)}{e.endDate !== e.startDate ? ` – ${formatDateDE(e.endDate)}` : ''}{e.startTime ? ` · ${e.startTime}` : ''}{e.location ? ` · ${e.location}` : ''}</small></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    ),
    reports: (
      <section className="card home-reports">
        <div className="card-head"><h2>Zuletzt bearbeitet</h2><button className="btn ghost small" onClick={() => navigate('berichte')}>Berichte <Icon name="arrow" size={16} /></button></div>
        {reports.length === 0 ? <p className="muted">Noch keine Serviceberichte.</p> : (
          <ul className="list">
            {reports.map((r) => <li key={r.id} onClick={() => navigate('berichte', r.id)}><span className="dot" style={{ background: EVENT_TYPES.einsatz.color }} /><div><b>{r.topic || r.customer || 'Ohne Titel'}</b><small>{[r.customer, r.site, r.projectNumber && `Projekt ${r.projectNumber}`].filter(Boolean).join(' · ')}</small></div></li>)}
          </ul>
        )}
        <button className="btn small" onClick={() => navigate('berichte', 'neu')}><Icon name="plus" size={15} /> Neuer Bericht</button>
      </section>
    ),
    trips: trips.length > 0 && (
      <section className="card home-trips">
        <div className="card-head"><h2>Anstehende Reisen</h2><button className="btn ghost small" onClick={() => navigate('reisen')}>Reisen <Icon name="arrow" size={16} /></button></div>
        <ul className="list">
          {trips.map((t) => <li key={t.id} onClick={() => navigate('reisen', t.id)}><span className="dot" style={{ background: EVENT_TYPES.reise.color }} /><div><b>{t.title || t.destination}</b><small>{formatDateDE(t.departure.slice(0, 10))} · {t.destination}</small></div></li>)}
        </ul>
      </section>
    ),
    miles: <MilesCard compact />,
    cards: <MemberCards />,
    quick: <section className="card home-quick"><QuickAccess /></section>,
  };

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <span className="eyebrow">{weekdayShort(today)}, {formatDateDE(today)} · KW {isoWeek(today)}{holiday ? ` · ${holiday}` : ''}</span>
          <h1>{greeting()}{s.name ? `, ${s.name.split(' ')[0]}` : ''}</h1>
          <p>{events.filter((e) => e.startDate <= today).length ? `Heute: ${events.filter((e) => e.startDate <= today).map((e) => e.title).join(', ')}` : 'Heute keine Termine eingetragen.'}</p>
        </div>
        <button className="stamp" onClick={() => navigate('zeit', 'neu')} aria-label="Arbeitszeit für heute eintragen">
          <span className="stamp-ico"><Icon name="plus" size={22} /></span>
          <span className="stamp-txt"><b>Arbeitszeit eintragen</b>
            <small>{todays.length ? todays.map((t) => `${TIME_KINDS[t.kind]} ${t.start ?? ''}–${t.end ?? ''}`).join(', ') : 'für heute'}</small></span>
        </button>
      </section>

      {groupWidgets(layout).map((g) => {
        const items = g.ids.map((id) => <Fragment key={id}>{widget[id]}</Fragment>);
        const key = g.ids.join('-');
        if (g.layout === 'kpi') return <div key={key} className="kpis">{items}</div>;
        if (g.layout === 'half') return <div key={key} className="grid2 kb-pair">{items}</div>;
        return items;
      })}
      <div className="home-customize"><button className="btn ghost small" onClick={() => setCustomizing(true)}><Icon name="edit" size={15} /> Startseite anpassen</button></div>
      {customizing && <CustomizeDialog list={layout} onClose={() => setCustomizing(false)} />}
    </>
  );
}

/** Hinweise aus „Reisedokumente“: abgelaufen, läuft bald ab, Impfung fällig, Reise ohne gültigen Pass/Visum */
function DocAlerts() {
  const today = todayISO();
  const docs = useLiveQuery(() => db.docs.toArray(), []) ?? [];
  const trips = useLiveQuery(() => db.trips.where('departure').aboveOrEqual(today).toArray(), [today]) ?? [];
  const items: { level: 'warn' | 'info'; text: string }[] = [];
  for (const d of docs) {
    if (d.kind === 'impfpass') continue;
    const st = docState(d.expires, today);
    if (st === 'expired') items.push({ level: 'warn', text: `${d.title || DOC_KIND[d.kind]} ist abgelaufen` });
    else if (st === 'soon' && (d.kind === 'pass' || d.kind === 'ausweis')) items.push({ level: 'info', text: `${d.title || DOC_KIND[d.kind]}: ${stateText(d.expires, today)} (bis ${formatDateDE(d.expires!)})` });
  }
  for (const v of latestByDisease(docs.flatMap((d) => d.vaccinations ?? []))) {
    if (v.until && v.until < today) items.push({ level: 'info', text: `Impfung ${v.disease} auffrischen (fällig seit ${formatDateDE(v.until)})` });
  }
  const soon = addDays(today, 60);
  for (const t of trips.filter((x) => x.departure.slice(0, 10) <= soon)) {
    for (const i of tripDocIssues(t, docs).filter((x) => x.level === 'warn')) items.push({ level: 'warn', text: `${t.title || t.country}: ${i.text}` });
  }
  if (!items.length) return null;
  return (
    <button className="card doc-alerts" onClick={() => navigate('dokumente')}>
      <b><Icon name="card" size={18} /> Reisedokumente</b>
      <ul className="doc-issues">{items.slice(0, 4).map((x) => <li key={x.text} className={x.level}>{x.text}</li>)}</ul>
    </button>
  );
}

/** Startseite anpassen: Bausteine ein-/ausblenden und verschieben, sofort gespeichert */
function CustomizeDialog({ list: initial, onClose }: { list: HomeWidget[]; onClose: () => void }) {
  const [list, setList] = useState(initial);
  const save = (l: HomeWidget[]) => { setList(l); void saveSettings({ homeWidgets: l }); };
  const shown = list.filter((w) => w.on).length;
  return (
    <Modal title="Startseite anpassen" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={() => save(defaultHome())}>Standard</button>
      <button className="btn primary" onClick={onClose}>Fertig</button>
    </>}>
      <p className="muted">Wähle aus, was auf der Startseite erscheinen soll, und ändere mit den Pfeilen die Reihenfolge. {shown} von {list.length} Bausteinen sind sichtbar.</p>
      <ul className="widget-list">
        {list.map((w, i) => {
          const d = HOME_WIDGETS[w.id];
          return (
            <li key={w.id} className={w.on ? '' : 'off'}>
              <label className="widget-toggle">
                <input type="checkbox" checked={w.on} onChange={(e) => save(list.map((x) => (x.id === w.id ? { ...x, on: e.target.checked } : x)))} />
                <span><b>{d.title}</b><small>{d.layout === 'kpi' ? 'Kennzahl · ' : ''}{d.sub}</small></span>
              </label>
              <button className="icon" aria-label={`${d.title} nach oben`} disabled={i === 0} onClick={() => save(moveWidget(list, i, -1))}><Icon name="chevL" size={16} /></button>
              <button className="icon" aria-label={`${d.title} nach unten`} disabled={i === list.length - 1} onClick={() => save(moveWidget(list, i, 1))}><Icon name="chevR" size={16} /></button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
