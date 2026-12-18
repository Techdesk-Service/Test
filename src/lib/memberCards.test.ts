import { describe, expect, it } from 'vitest';
import { cardNumber, cleanCard, memberCards, textOn, type MemberCard } from './memberCards';

const card = (x: Partial<MemberCard>): MemberCard => ({ id: 'a', kind: 'hotel', program: 'Marriott Bonvoy', tier: 'Gold Elite', number: '123 456 789', name: '', validUntil: '', color: '#8a3324', url: '', ...x });

describe('Weitere Karten', () => {
  it('Kreditkarte: nur die letzten 4 Ziffern, keine Fotos', () => {
    const c = cleanCard(card({ kind: 'kredit', program: 'American Express', number: '3782 822463 10005', front: 'data:x', back: 'data:y' }));
    expect(c.number).toBe('0005');
    expect(c.front).toBeUndefined();
    expect(c.back).toBeUndefined();
    expect(cardNumber(c, true)).toBe('•••• 0005');
  });
  it('Mitgliedskarte: Nummer ohne Leerzeichen, Fotos bleiben, Anzeige verdeckt oder gruppiert', () => {
    const c = cleanCard(card({ front: 'data:x' }));
    expect(c.number).toBe('123456789');
    expect(c.front).toBe('data:x');
    expect(cardNumber(c, false)).toBe('•••• 6789');
    expect(cardNumber(c, true)).toBe('1234 5678 9');
  });
  it('Unbrauchbares fällt weg, Farbe und Art werden abgesichert', () => {
    const l = memberCards([card({ id: '' }), card({ program: '', number: '' }), card({ id: 'b', color: 'red', kind: 'quatsch' as never, validUntil: '12/27' })]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: 'b', kind: 'sonst', color: '#3b4a63', validUntil: '' });
    expect(memberCards(undefined)).toEqual([]);
  });
  it('Schriftfarbe passend zur Kartenfarbe', () => {
    expect(textOn('#e8b500')).toBe('#1d2433');
    expect(textOn('#1e1852')).toBe('#fff');
  });
});
