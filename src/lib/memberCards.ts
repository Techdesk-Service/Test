/** Weitere Karten unter Reisen: Kreditkarten, Hotel-, Airline-, Mietwagen- und Bahnprogramme (nur auf diesem Gerät) */

export type CardKind = 'kredit' | 'hotel' | 'airline' | 'auto' | 'bahn' | 'sonst';

export const CARD_KINDS: Record<CardKind, string> = {
  kredit: 'Kreditkarte', hotel: 'Hotel', airline: 'Airline', auto: 'Mietwagen', bahn: 'Bahn', sonst: 'Sonstige',
};

export interface MemberCard {
  id: string;
  kind: CardKind;
  /** Programm bzw. Karte, z. B. „American Express“, „Marriott Bonvoy“ */
  program: string;
  /** Status / Kartenart, z. B. „Gold“, „Platinum Elite“ */
  tier: string;
  /** Mitgliedsnummer; bei Kreditkarten nur die letzten 4 Ziffern */
  number: string;
  name: string;
  validUntil: string; // JJJJ-MM
  color: string;
  url: string;
  front?: string; // Foto (JPEG-Data-URL), nicht bei Kreditkarten
  back?: string;
}

export interface CardPreset { program: string; kind: CardKind; color: string; url: string; tiers?: string[] }

export const CARD_PRESETS: CardPreset[] = [
  { program: 'American Express', kind: 'kredit', color: '#2e77bb', url: 'https://www.americanexpress.com/de-de/', tiers: ['Green', 'Gold', 'Platinum', 'Business Gold', 'Business Platinum'] },
  { program: 'Firmenkreditkarte', kind: 'kredit', color: '#3b4a63', url: '' },
  { program: 'Marriott Bonvoy', kind: 'hotel', color: '#8a3324', url: 'https://www.marriott.com/loyalty.mi', tiers: ['Member', 'Silver Elite', 'Gold Elite', 'Platinum Elite', 'Titanium Elite', 'Ambassador Elite'] },
  { program: 'Hilton Honors', kind: 'hotel', color: '#104c97', url: 'https://www.hilton.com/de/hilton-honors/', tiers: ['Member', 'Silver', 'Gold', 'Diamond'] },
  { program: 'IHG One Rewards', kind: 'hotel', color: '#2c2a29', url: 'https://www.ihg.com/onerewards/', tiers: ['Club', 'Silver Elite', 'Gold Elite', 'Platinum Elite', 'Diamond Elite'] },
  { program: 'ALL – Accor Live Limitless', kind: 'hotel', color: '#1e1852', url: 'https://all.accor.com', tiers: ['Classic', 'Silver', 'Gold', 'Platinum', 'Diamond'] },
  { program: 'World of Hyatt', kind: 'hotel', color: '#5a3e2b', url: 'https://world.hyatt.com', tiers: ['Member', 'Discoverist', 'Explorist', 'Globalist'] },
  { program: 'Radisson Rewards', kind: 'hotel', color: '#1d1d1b', url: 'https://www.radissonhotels.com/rewards', tiers: ['Club', 'Premium', 'VIP'] },
  { program: 'Best Western Rewards', kind: 'hotel', color: '#003c7e', url: 'https://www.bestwestern.de', tiers: ['Blue', 'Gold', 'Platinum', 'Diamond', 'Diamond Select'] },
  { program: 'Flying Blue', kind: 'airline', color: '#0b2d6b', url: 'https://www.flyingblue.com', tiers: ['Explorer', 'Silver', 'Gold', 'Platinum'] },
  { program: 'Emirates Skywards', kind: 'airline', color: '#a3141d', url: 'https://www.emirates.com/skywards', tiers: ['Blue', 'Silver', 'Gold', 'Platinum'] },
  { program: 'Qatar Privilege Club', kind: 'airline', color: '#5c0632', url: 'https://www.qatarairways.com/privilegeclub', tiers: ['Burgundy', 'Silver', 'Gold', 'Platinum'] },
  { program: 'Sixt', kind: 'auto', color: '#ff5f00', url: 'https://www.sixt.de', tiers: ['Gold', 'Platinum', 'Diamond'] },
  { program: 'Europcar Privilege', kind: 'auto', color: '#007a33', url: 'https://www.europcar.de', tiers: ['Club', 'Executive', 'Elite'] },
  { program: 'Hertz Gold Plus Rewards', kind: 'auto', color: '#e8b500', url: 'https://www.hertz.de', tiers: ['Gold', 'Five Star', 'President’s Circle'] },
  { program: 'BahnCard / BahnBonus', kind: 'bahn', color: '#c50014', url: 'https://www.bahn.de/bahnbonus', tiers: ['BahnCard 25', 'BahnCard 50', 'BahnCard 100', 'Comfort-Status'] },
];

export const MAX_CARDS = 20;
const DEFAULT_COLOR = '#3b4a63';

/** Nur Ziffern bei Kreditkarten, davon die letzten 4: volle Kartennummer, Prüfnummer und PIN werden nie gespeichert */
export const creditDigits = (n: string) => n.replace(/\D/g, '').slice(-4);

/** Gespeicherten Stand bereinigen – auch nach dem Einspielen einer Sicherung */
export function cleanCard(c: MemberCard): MemberCard {
  const kind: CardKind = c.kind in CARD_KINDS ? c.kind : 'sonst';
  const color = /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color : DEFAULT_COLOR;
  const base: MemberCard = {
    id: c.id, kind, program: (c.program ?? '').trim(), tier: (c.tier ?? '').trim(), name: (c.name ?? '').trim(),
    validUntil: /^\d{4}-\d{2}$/.test(c.validUntil ?? '') ? c.validUntil : '', color, url: (c.url ?? '').trim(),
    number: kind === 'kredit' ? creditDigits(c.number ?? '') : (c.number ?? '').replace(/\s+/g, '').slice(0, 30),
  };
  if (kind !== 'kredit') { if (c.front) base.front = c.front; if (c.back) base.back = c.back; }
  return base;
}

export const memberCards = (saved: MemberCard[] | undefined): MemberCard[] =>
  (saved ?? []).filter((c) => c && c.id && (c.program || c.number)).map(cleanCard).slice(0, MAX_CARDS);

export const cardTitle = (c: MemberCard) => c.program || CARD_KINDS[c.kind];

/** Anzeige der Nummer: Kreditkarten immer nur Endziffern, sonst in Vierergruppen bzw. verdeckt */
export function cardNumber(c: MemberCard, show: boolean): string {
  if (!c.number) return '';
  if (c.kind === 'kredit') return `•••• ${c.number}`;
  if (show) return c.number.replace(/(.{4})(?=.)/g, '$1 ');
  return c.number.length > 4 ? `•••• ${c.number.slice(-4)}` : c.number;
}

/** Hell oder dunkel schreiben, je nach Kartenfarbe */
export function textOn(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#1d2433' : '#fff';
}
