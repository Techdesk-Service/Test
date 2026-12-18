import { useState } from 'react';
import { Field, Modal, useToast } from '../components';
import { saveSettings, useSettings } from '../db';
import { Icon } from '../icons';
import { uid } from '../lib/dates';
import { CARD_KINDS, CARD_PRESETS, MAX_CARDS, cardNumber, cardTitle, cleanCard, creditDigits, memberCards, textOn, type CardKind, type CardPreset, type MemberCard } from '../lib/memberCards';
import { CardPhotoField, useCardShot } from './MilesCard';

const validText = (v: string) => (v ? `${v.slice(5, 7)}/${v.slice(2, 4)}` : '');
const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false);
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

function CardFace({ c, show, back }: { c: MemberCard; show?: boolean; back?: boolean }) {
  const photo = back ? c.back : c.front;
  if (photo) return <div className={`mc-face mm-photo${back ? ' mm-back' : ''}`}><img src={photo} alt={`${cardTitle(c)} ${back ? 'Rückseite' : 'Vorderseite'}`} /></div>;
  const style = { background: `linear-gradient(135deg, ${c.color} 0%, color-mix(in srgb, ${c.color} 70%, #000) 100%)`, color: textOn(c.color) };
  if (back) return (
    <div className="mc-face mm-back" style={style}>
      <div className="mm-strip" />
      <div className="mm-back-info"><span>{cardTitle(c)}</span>{c.number && c.kind !== 'kredit' && <b>{cardNumber(c, true)}</b>}</div>
    </div>
  );
  return (
    <div className="mc-face" style={style}>
      <div className="mm-top"><span className="mm-brand">{cardTitle(c)}</span>{c.kind === 'kredit' ? <span className="mm-chip" aria-hidden /> : <small className="mc-kind">{CARD_KINDS[c.kind]}</small>}</div>
      {c.tier && <div className="mm-status">{c.tier}</div>}
      <div className="mm-num">{cardNumber(c, !!show) || ' '}</div>
      <div className="mm-bottom"><span>{c.name || ' '}</span>{c.validUntil && <span><small>gültig bis</small> {validText(c.validUntil)}</span>}</div>
    </div>
  );
}

/** Weitere Karten: Kreditkarten und Mitgliedskarten von Hotels, Airlines, Mietwagen, Bahn */
export function MemberCards() {
  const s = useSettings();
  const cards = memberCards(s.memberCards);
  const [open, setOpen] = useState<MemberCard | null>(null);
  const [edit, setEdit] = useState<MemberCard | 'neu' | null>(null);
  const save = (l: MemberCard[]) => saveSettings({ memberCards: l });

  return (
    <section className="card mc-card">
      <div className="card-head"><h2><Icon name="card" size={18} /> Weitere Karten</h2>
        {cards.length < MAX_CARDS && <button className="btn small ghost" onClick={() => setEdit('neu')}>+ Karte</button>}</div>
      {cards.length === 0 ? (
        <button className="mc-empty" onClick={() => setEdit('neu')}>
          <Icon name="plus" size={22} /><span><b>Karte hinzufügen</b><small>z. B. American Express, Marriott Bonvoy, Hilton Honors, Sixt, BahnCard</small></span>
        </button>
      ) : (
        <div className="mc-grid">
          {cards.map((c) => <button key={c.id} className="mc-tile" onClick={() => setOpen(c)} aria-label={`${cardTitle(c)} öffnen`}><CardFace c={c} /></button>)}
        </div>
      )}
      {open && <CardView c={open} onClose={() => setOpen(null)} onEdit={() => { setEdit(open); setOpen(null); }} />}
      {edit && <CardEdit card={edit === 'neu' ? undefined : edit} name={s.name} onClose={() => setEdit(null)}
        onSave={async (c) => { await save(edit === 'neu' ? [...cards, c] : cards.map((x) => (x.id === c.id ? c : x))); setEdit(null); }}
        onDelete={async (id) => { await save(cards.filter((x) => x.id !== id)); setEdit(null); }} />}
    </section>
  );
}

function CardView({ c, onClose, onEdit }: { c: MemberCard; onClose: () => void; onEdit: () => void }) {
  const toast = useToast();
  const [flip, setFlip] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <Modal title={cardTitle(c)} onClose={onClose} footer={<>
      <button className="btn" onClick={onEdit}><Icon name="edit" size={15} /> Bearbeiten</button><span className="spacer" />
      <button className="btn primary" onClick={onClose}>Schließen</button></>}>
      <button className={`mm-flip mc-big${flip ? ' on' : ''}`} onClick={() => setFlip(!flip)} aria-label="Karte umdrehen">
        <div className="mm-inner"><CardFace c={c} show={show} /><CardFace c={c} back /></div>
      </button>
      <div className="row wrap mc-actions">
        {c.url && <a className="btn primary" href={c.url} {...ext}>{cardTitle(c)} öffnen ↗</a>}
        {c.number && c.kind !== 'kredit' && <>
          <button className="btn" onClick={async () => toast((await copy(c.number)) ? 'Nummer kopiert' : 'Kopieren nicht möglich')}><Icon name="copy" size={16} /> Nummer kopieren</button>
          {!c.front && <button className="btn ghost" onClick={() => setShow(!show)}>{show ? 'Nummer verbergen' : 'Nummer zeigen'}</button>}
        </>}
      </div>
      <p className="muted small">{c.kind === 'kredit' ? 'Von Kreditkarten speichert TechDesk nur die letzten 4 Ziffern.' : 'Karte antippen zum Umdrehen.'}</p>
    </Modal>
  );
}

function CardEdit({ card, name, onClose, onSave, onDelete }: { card?: MemberCard; name: string; onClose: () => void; onSave: (c: MemberCard) => void; onDelete: (id: string) => void }) {
  const toast = useToast();
  const [d, setD] = useState<MemberCard | null>(card ?? null);
  const { take, modal } = useCardShot<'front' | 'back'>((side, url) => setD((x) => (x ? { ...x, [side]: url } : x)));
  if (modal) return modal;

  const pick = (p?: CardPreset) => setD({ id: uid(), kind: p?.kind ?? 'sonst', program: p?.program ?? '', tier: '', number: '', name: '', validUntil: '', color: p?.color ?? '#3b4a63', url: p?.url ?? '' });

  if (!d) return (
    <Modal title="Karte hinzufügen" onClose={onClose}>
      <p className="muted small">Vorlage wählen – Farbe und Link sind dann schon eingetragen. Oder eine eigene Karte anlegen.</p>
      {(Object.keys(CARD_KINDS) as CardKind[]).filter((k) => CARD_PRESETS.some((p) => p.kind === k)).map((k) => (
        <div key={k} className="mc-presets">
          <h3>{CARD_KINDS[k]}</h3>
          <div className="row wrap">{CARD_PRESETS.filter((p) => p.kind === k).map((p) => (
            <button key={p.program} className="btn small mc-preset" onClick={() => pick(p)}><i style={{ background: p.color }} />{p.program}</button>
          ))}</div>
        </div>
      ))}
      <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => pick()}>+ Eigene Karte</button>
    </Modal>
  );

  const credit = d.kind === 'kredit';
  const tiers = CARD_PRESETS.find((p) => p.program === d.program)?.tiers ?? [];
  const valid = !!d.program.trim();
  return (
    <Modal title={card ? cardTitle(card) : 'Neue Karte'} onClose={onClose} footer={<>
      {card && <button className="btn danger" onClick={() => { if (confirm(`„${cardTitle(card)}“ von diesem Gerät entfernen?`)) onDelete(card.id); }}>Karte entfernen</button>}
      <span className="spacer" />
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={!valid} onClick={() => { onSave(cleanCard(d)); toast('Karte gespeichert'); }}>Speichern</button>
    </>}>
      <div className="mc-preview"><CardFace c={cleanCard(d)} show /></div>
      <div className="form">
        <Field label="Art">
          <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as CardKind })}>
            {(Object.keys(CARD_KINDS) as CardKind[]).map((k) => <option key={k} value={k}>{CARD_KINDS[k]}</option>)}
          </select>
        </Field>
        <Field label="Programm / Karte"><input value={d.program} onChange={(e) => setD({ ...d, program: e.target.value })} placeholder="z. B. Marriott Bonvoy" /></Field>
        <Field label={credit ? 'Kartenart' : 'Status'}>
          <input list="mc-tiers" value={d.tier} onChange={(e) => setD({ ...d, tier: e.target.value })} placeholder={tiers[0] ? `z. B. ${tiers[0]}` : 'optional'} />
          <datalist id="mc-tiers">{tiers.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        {credit
          ? <Field label="Letzte 4 Ziffern (optional)" hint="Mehr wird bewusst nicht gespeichert – keine volle Nummer, keine Prüfnummer, keine PIN."><input inputMode="numeric" autoComplete="off" value={d.number} onChange={(e) => setD({ ...d, number: creditDigits(e.target.value) })} placeholder="1234" /></Field>
          : <Field label="Mitgliedsnummer (optional)"><input autoComplete="off" value={d.number} onChange={(e) => setD({ ...d, number: e.target.value.replace(/\s+/g, '').slice(0, 30) })} /></Field>}
        <Field label="Name auf der Karte"><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder={name || 'Name'} /></Field>
        <Field label={credit ? 'Gültig bis' : 'Status gültig bis'}><input type="month" value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} /></Field>
        <Field label="Kartenfarbe"><input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} /></Field>
        <Field label="Link (App/Website)" wide><input inputMode="url" value={d.url} onChange={(e) => setD({ ...d, url: e.target.value })} placeholder="https://" /></Field>
        {!credit && <div className="wide mm-photos">
          <CardPhotoField label="Vorderseite" src={d.front} onTake={(c) => take('front', c)} onRemove={() => setD({ ...d, front: undefined })} />
          <CardPhotoField label="Rückseite" src={d.back} onTake={(c) => take('back', c)} onRemove={() => setD({ ...d, back: undefined })} />
        </div>}
        <p className="muted small wide">{credit
          ? 'Kreditkarten ohne Foto: Auf der Karte stehen Nummer und Prüfnummer, die gehören nicht in eine App. Für Zahlungen nutze die App deiner Bank bzw. von American Express.'
          : 'Alles bleibt nur auf diesem Gerät. TechDesk meldet sich nirgends an und speichert keine Zugangsdaten.'}</p>
      </div>
    </Modal>
  );
}
