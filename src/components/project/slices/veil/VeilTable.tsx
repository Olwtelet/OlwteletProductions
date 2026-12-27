'use client';
// "Monte a mesa": who sits at a table of Veil, chosen by the visitor as the host chooses it in the game. Every table uses
// five sigils: three are always there, and two seats change hands (the Regente's, among three; the Diplomata's, among four).
// Factions give the table two sides. The rules are the game's (veilgame.pages.dev/rules, "Os sigilos" and "Expansões"):
//   - whoever takes a seat is never at the same table as its holder;
//   - the sides alternate around the table, and allies cannot attack each other while there are two of them;
//   - the ranked queue always plays one fixed table (`ranked`), which no one chooses.
import { useId, useState, type CSSProperties } from 'react';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { Steady } from './Steady';
import s from './veil.module.css';

export type SeatId = 'regente' | 'diplomata';
interface Sigil {
  id: string;
  name: string;
  declares: string | null;
  blocks: string | null;
  /** the seat this sigil can take; the ones without it are at every table */
  seat?: SeatId;
}
interface Table {
  regente: string;
  diplomata: string;
  factions: boolean;
}
interface Factions {
  title: string;
  on: string;
  off: string;
  names: [string, string];
}

const SEATS: ReadonlyArray<{ id: SeatId; legend: string }> = [
  { id: 'regente', legend: 'Vaga do Regente' },
  { id: 'diplomata', legend: 'Vaga do Diplomata' },
];
/** people drawn around the table when it has sides */
const PEOPLE = 6;
const ANY_TABLE = 'Quem abre a mesa escolhe, e todos veem antes de sentar.';
const cardUrl = (id: string) => `/projects/veil/cartas/${id}.svg`;
const same = (a: Table, b: Table) => a.regente === b.regente && a.diplomata === b.diplomata && a.factions === b.factions;

const powers = ({ name, declares, blocks }: Sigil) => (
  <>
    <h3 className={s.Name}>{name}</h3>
    <dl className={s.Powers}>
      {declares && (
        <div>
          <dt>Declara</dt>
          <dd>{declares}</dd>
        </div>
      )}
      {blocks && (
        <div>
          <dt>Bloqueia</dt>
          <dd>{blocks}</dd>
        </div>
      )}
    </dl>
  </>
);

/** one place at the table; `candidates` are the sigils that can take it (their texts hold its height) */
function Seated({ sigil, candidates = [], area, dealt }: { sigil: Sigil; candidates?: Sigil[]; area: string; dealt: boolean }) {
  return (
    <div className={cx(s.Seat, !candidates.length && s.Seat__Fixed)} style={{ gridArea: area }}>
      <div className={s.Card}>
        {/* a new occupant is a new image: it is dealt over the card back */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={sigil.id} className={dealt ? s.Dealt : undefined} src={cardUrl(sigil.id)} width={240} height={320} alt="" loading="lazy" decoding="async" />
      </div>
      <Steady all={candidates.map(powers)}>
        <div>{powers(sigil)}</div>
      </Steady>
    </div>
  );
}

export default function VeilTable({ slice }: { slice: PrismicData }) {
  const { title, description, sigils, start, ranked, factions } = slice.primary as {
    title: string;
    description: string;
    sigils: Sigil[];
    start: Table;
    ranked: Table;
    factions: Factions;
  };
  const [table, setTable] = useState<Table>(start);
  /** a card is dealt only in a seat whose occupant the visitor has changed */
  const [dealt, setDealt] = useState<Partial<Record<SeatId, boolean>>>({});
  const group = useId();
  const sit = (seat: SeatId, id: string) => {
    setDealt((d) => ({ ...d, [seat]: true }));
    setTable((t) => ({ ...t, [seat]: id }));
  };

  const find = (id: string) => sigils.find((x) => x.id === id) as Sigil;
  const fixed = sigils.filter((x) => !x.seat);
  const classic = same(table, { regente: 'regente', diplomata: 'diplomata', factions: false });
  const changes = [table.factions && factions.title, ...SEATS.map(({ id }) => table[id] !== id && find(table[id]).name)].filter(Boolean);
  const note = classic ? 'É a mesa clássica.' : same(table, ranked) ? 'É assim que se joga o ranqueado.' : ANY_TABLE;
  const longest = SEATS.map(({ id }) => sigils.filter((x) => x.seat === id).reduce((a, x) => (x.name.length > a.length ? x.name : a), ''));
  const sentence = (parts: unknown[], text: string) => (
    <>
      <strong>Nesta mesa: {parts.length ? parts.join(' · ') : 'jogo-base'}.</strong> {text}
    </>
  );

  return (
    <section className={s.Veil} data-slice-type={slice.slice_type}>
      <div className={s.CourtHead}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <div className={s.BoardBox}>
        <div className={s.Board}>
          {SEATS.map(({ id }) => (
            <Seated key={id} sigil={find(table[id])} candidates={sigils.filter((x) => x.seat === id)} area={id} dealt={!!dealt[id]} />
          ))}
          {SEATS.map(({ id, legend }) => (
            <fieldset key={id} className={s.Chooser} style={{ gridArea: `vaga-${id}` }}>
              <legend>{legend}</legend>
              {sigils
                .filter((x) => x.seat === id)
                .map((x) => (
                  <label key={x.id} className={s.Option}>
                    <input type="radio" name={`${group}-${id}`} value={x.id} checked={table[id] === x.id} onChange={() => sit(id, x.id)} />
                    <span className={s.Eyes} style={{ backgroundImage: `url(${cardUrl(x.id)})` }} aria-hidden="true" />
                    <span className={s.OptionName}>{x.name}</span>
                  </label>
                ))}
            </fieldset>
          ))}
          {fixed.map((x, i) => (
            <Seated key={x.id} sigil={x} area={`fixo-${i}`} dealt={false} />
          ))}
          <div className={s.Sides} style={{ gridArea: 'lados' }}>
            <label className={s.Switch}>
              <input type="checkbox" role="switch" checked={table.factions} onChange={() => setTable((t) => ({ ...t, factions: !t.factions }))} />
              <span className={s.SwitchTrack} aria-hidden="true" />
              <span className={s.Name}>{factions.title}</span>
            </label>
            <ul className={s.People} data-sides={table.factions || undefined} aria-hidden="true">
              {Array.from({ length: PEOPLE }, (_, i) => (
                <li key={i} style={{ '--sigil': `url(/projects/veil/faccoes/${i % 2 ? 'conjura' : 'vigilia'}.svg)` } as CSSProperties}>
                  <span className={s.Sigil} />
                  {factions.names[i % 2]}
                </li>
              ))}
            </ul>
            <Steady all={[factions.on, factions.off]}>
              <p>{table.factions ? factions.on : factions.off}</p>
            </Steady>
            <div className={s.ThisTable}>
              <Steady all={[sentence([factions.title, ...longest], ANY_TABLE)]}>
                <p role="status">{sentence(changes, note)}</p>
              </Steady>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
