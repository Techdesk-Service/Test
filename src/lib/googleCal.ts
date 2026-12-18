/** Google Kalender lesen – Anmeldung über Google Identity Services im Browser, kein eigener Server.
 *  Das Zugriffstoken bleibt nur in dieser Sitzung (max. 1 Stunde) und wird nirgends gespeichert. */
import type { GoogleEvent } from './extcal';

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_KEY = 'techdesk-gcal-token';

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken: (o?: { prompt?: string }) => void; callback: (r: TokenResponse) => void }
declare global {
  interface Window { google?: { accounts: { oauth2: { initTokenClient: (c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }) => TokenClient; revoke: (t: string, cb?: () => void) => void } } } }
}

export const googleClientId = (saved?: string) => (saved?.trim() || import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

let loading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error('Google-Anmeldung nicht erreichbar – Internetverbindung prüfen.')); };
    document.head.appendChild(s);
  });
  return loading;
}

function cachedToken(): string | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { token: string; exp: number } | null;
    return t && t.exp > Date.now() + 60_000 ? t.token : null;
  } catch { return null; }
}

/** Gültiges Token aus dieser Sitzung, ohne nachzufragen */
export const hasGoogleSession = () => !!cachedToken();

/** Token holen; beim ersten Mal (interactive) zeigt Google das Anmelde-/Freigabefenster. Muss aus einem Klick heraus aufgerufen werden. */
export async function googleToken(clientId: string, interactive: boolean): Promise<string> {
  const c = cachedToken();
  if (c) return c;
  if (!interactive) throw new Error('Bitte mit Google verbinden.');
  if (!clientId) throw new Error('Für Google Kalender fehlt noch die Client-ID.');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error_description || r.error || 'Google-Anmeldung abgebrochen.'));
        try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 })); } catch { /* privat */ }
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Google-Anmeldung abgebrochen.' : e.type === 'popup_failed_to_open' ? 'Das Google-Fenster wurde blockiert – Pop-ups für TechDesk erlauben.' : (e.message || 'Google-Anmeldung fehlgeschlagen.'))),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

export function googleSignOut() {
  const t = cachedToken();
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* egal */ }
  if (t) window.google?.accounts.oauth2.revoke(t);
}

async function get<T>(token: string, path: string): Promise<T> {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) { try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* egal */ } throw new Error('Google-Anmeldung abgelaufen – bitte erneut abgleichen.'); }
  if (r.status === 404) throw new Error('Kalender bei Google nicht mehr gefunden.');
  if (!r.ok) throw new Error(`Google Kalender antwortet nicht (${r.status}).`);
  return r.json() as Promise<T>;
}

export interface GoogleCalendarInfo { id: string; summary: string; backgroundColor?: string; primary?: boolean; accessRole?: string }

export async function listGoogleCalendars(token: string): Promise<GoogleCalendarInfo[]> {
  const r = await get<{ items?: GoogleCalendarInfo[] }>(token, '/users/me/calendarList?minAccessRole=reader&maxResults=250');
  return (r.items ?? []).sort((a, b) => Number(!!b.primary) - Number(!!a.primary) || a.summary.localeCompare(b.summary));
}

/** Alle Termine eines Kalenders im Zeitraum, Serien bereits einzeln aufgelöst */
export async function fetchGoogleEvents(token: string, calendarId: string, from: string, to: string): Promise<GoogleEvent[]> {
  const out: GoogleEvent[] = [];
  let page: string | undefined;
  for (let i = 0; i < 20; i++) {
    const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeMin: new Date(from + 'T00:00:00').toISOString(), timeMax: new Date(to + 'T23:59:59').toISOString() });
    if (page) q.set('pageToken', page);
    const r = await get<{ items?: GoogleEvent[]; nextPageToken?: string }>(token, `/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    out.push(...(r.items ?? []));
    page = r.nextPageToken;
    if (!page) break;
  }
  return out;
}
