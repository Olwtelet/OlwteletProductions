'use client';
// "Duvide desta página": the one decision Veil is made of, in one round. The page holds two cards face down, declares
// a character's action and the visitor doubts it or lets it pass. The rules are the game's (veilgame.pages.dev/rules):
//   - a declaration does not need the card;
//   - a challenge against a true declaration costs the challenger an influence, and only the claimed card is shown;
//   - against a false one, whoever declared loses an influence: one card is turned up and struck;
//   - a declaration nobody challenges takes effect, and the cards stay face down. The visitor never finds out. (In the game
//     the target of Extorquir and Desordem may still block; the round has no second move, and its texts say so);
//   - a table uses five characters: three are always there, and two seats change hands (VeilTable). The first round is the
//     classic table; from the second on, each one seats whoever it likes.
// The hand is dealt before the question is answered. It is not in the DOM until a card is turned.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { Steady } from './Steady';
import type { SeatId } from './VeilTable';
import s from './veil.module.css';

interface Sigil {
  id: string;
  name: string;
  /** the name with its article: "o Regente", "a Lâmina" */
  the: string;
  /** the seat it can take; the holder of a seat is the first of its candidates */
  seat?: SeatId;
}
interface Claim {
  sigil: string;
  action: string;
  /** what happens when nobody challenges */
  effect: string;
  /** the same, told after the visitor let it pass */
  passed: string;
  /** what else a caught bluff costs */
  caught?: string;
}
interface Round {
  /** the five characters of this table's deck */
  table: Sigil[];
  claim: Claim;
  hand: [string, string];
  /** which card is lost when the declaration was false */
  loses: 0 | 1;
}
type Answer = 'doubt' | 'pass';

/** copies of each character in the deck of a table of up to six people */
const COPIES = 3;
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Who sits at the table: the three of always and one candidate for each seat (the holders, on the classic table). */
function seat(sigils: Sigil[], classic: boolean): Sigil[] {
  const taken: Partial<Record<SeatId, Sigil>> = {};
  for (const id of ['regente', 'diplomata'] as const) {
    const candidates = sigils.filter((x) => x.seat === id);
    taken[id] = classic ? candidates[0] : pick(candidates);
  }
  return sigils.filter((x) => !x.seat || taken[x.seat] === x);
}

/** Two cards from the table's deck, then a declaration: true about half the time, false otherwise. */
function deal(sigils: Sigil[], claims: Claim[], fixed?: Claim): Round {
  for (;;) {
    const table = seat(sigils, !!fixed);
    const deck = table.flatMap(({ id }) => Array.from({ length: COPIES }, () => id));
    const hand = [0, 1].map(() => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]) as [string, string];
    const honest = Math.random() < 0.5;
    const options = (fixed ? [fixed] : claims).filter((c) => table.some((x) => x.id === c.sigil) && hand.includes(c.sigil) === honest);
    if (options.length) return { table, claim: pick(options), hand, loses: Math.random() < 0.5 ? 0 : 1 };
  }
}

const LIST = new Intl.ListFormat('pt-BR');
const cardUrl = (id: string) => `/projects/veil/cartas/${id}.svg`;

/** the declaration, and who may be behind it */
function Question({ claim, claimed, names }: { claim: Claim; claimed: Sigil; names: string[] }) {
  return (
    <>
      <h3 className={s.Shout}>Esta página declara {claim.action}.</h3>
      <p className={s.Claim}>
        <span className={s.Sigil} style={{ '--sigil': `url(/projects/veil/sigilos/${claimed.id}.svg)` } as CSSProperties} aria-hidden="true" />
        alega {claimed.name}
      </p>
      <p className={s.CallNote}>{claim.effect}</p>
      <p className={s.CallTable}>O baralho desta mesa tem {LIST.format(names)}.</p>
    </>
  );
}

export default function VeilDoubt({ slice }: { slice: PrismicData }) {
  const { title, description, sigils, claims } = slice.primary as { title: string; description: string; sigils: Sigil[]; claims: Claim[] };
  // the first declaration is always the same one (the server renders it); the hand behind it is not
  const [round, setRound] = useState<Round>(() => deal(sigils, claims, claims[0]));
  const [answer, setAnswer] = useState<Answer | null>(null);
  const plates = useRef<HTMLDivElement>(null);
  const answered = useRef(false);

  // the faces are small vectors: have them ready before the first card turns
  useEffect(() => {
    for (const { id } of sigils) new Image().src = cardUrl(id);
  }, [sigils]);
  // the plates are replaced after an answer: keep the keyboard where it was
  useEffect(() => {
    if (answered.current) plates.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [answer]);

  const { table, claim, hand, loses } = round;
  const sigil = (id: string) => sigils.find((x) => x.id === id) as Sigil;
  const claimed = sigil(claim.sigil);
  const honest = hand.includes(claim.sigil);
  /** the table whose names take the most room */
  const longest = (['regente', null, 'diplomata'] as const).flatMap((id) => (id ? [sigils.filter((x) => x.seat === id).reduce((a, x) => (x.name.length > a.length ? x.name : a), '')] : sigils.filter((x) => !x.seat).map((x) => x.name)));
  const turned = answer !== 'doubt' ? null : honest ? hand.indexOf(claim.sigil) : loses;

  const reply = (a: Answer) => {
    answered.current = true;
    setAnswer(a);
  };
  const again = () => {
    setRound(deal(sigils, claims));
    setAnswer(null);
  };

  const outcome =
    answer === 'pass'
      ? { shout: 'Você deixou passar.', text: `${claim.passed} As cartas dela continuam fechadas, e você não vai saber se era verdade.` }
      : honest
        ? { shout: 'Era verdade.', text: `Aqui está ${claimed.the}. Quem contesta errado perde uma influência, e desta vez foi você.` }
        : { shout: 'Era blefe.', text: `Não havia ${claimed.name} nesta mão. A página perde uma influência: ${sigil(hand[loses]).the}, agora à vista de todos.${claim.caught ? ` ${claim.caught}` : ''}` };

  return (
    <section className={cx(s.Veil, s.Doubt)} data-slice-type={slice.slice_type}>
      <h2 className={s.Title}>{title}</h2>
      <p className={s.Lede}>{description}</p>
      <div className={s.Table}>
        <div className={s.Call}>
          {/* every declaration keeps its room: neither the answer nor the next round moves the page */}
          <Steady
            all={claims.map((c) => (
              <div key={c.sigil} className={s.CallText}>
                <Question claim={c} claimed={sigil(c.sigil)} names={longest} />
              </div>
            ))}
          >
            <div className={s.CallText} aria-live="polite">
              {answer ? (
                <>
                  <h3 className={s.Shout}>{outcome.shout}</h3>
                  <p className={s.CallNote}>{outcome.text}</p>
                </>
              ) : (
                <Question claim={claim} claimed={claimed} names={table.map((x) => x.name)} />
              )}
            </div>
          </Steady>
          <div className={s.Plates} ref={plates}>
            {answer ? (
              <button type="button" className={s.Plate} onClick={again}>
                Outra rodada
              </button>
            ) : (
              <>
                <button type="button" className={cx(s.Plate, s.Plate__Primary)} onClick={() => reply('doubt')}>
                  Contestar
                </button>
                <button type="button" className={s.Plate} onClick={() => reply('pass')}>
                  Permitir
                </button>
              </>
            )}
          </div>
        </div>
        <div className={s.Hand}>
          {hand.map((id, i) => {
            const open = turned === i;
            return (
              <div key={i} className={s.Slot}>
                <div className={cx(s.Flip, open && s.Flip__Open)}>
                  <div className={s.Face}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cardUrl('verso')} width={240} height={320} alt={open ? '' : 'Carta fechada'} />
                  </div>
                  <div className={cx(s.Face, s.Face__Front, open && !honest && s.Face__Lost)}>
                    {open && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cardUrl(id)} width={240} height={320} alt={honest ? `Carta mostrada: ${sigil(id).name}` : `Influência perdida: ${sigil(id).name}`} />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
