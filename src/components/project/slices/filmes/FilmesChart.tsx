'use client';
// "Sete barras, sete sessões": the programme laid out as the SMPTE test card the opening ends in. Seven bars are seven
// sessions around today; the open one is wide and reads, the others wait on their colour. The card's bottom row is the
// control: −I goes back seven sessions, the white patch returns to today, +Q goes forward. Each bar rings on the note the
// opening's score gives it. On a phone the bars lie down, one per row.
import { useId, useState } from 'react';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { hour, longDate, momentOf, nextIndex, rating, sessionUrl, shortDate, weekday, WHEN, type Session } from './schedule';
import { ringBar } from './score';
import s from './filmes.module.css';

const BARS = 7;
/** ms the bars take to open and close when they lie down (filmes.module.css) */
const FOLD = 420;

/** Lying down, the bar that closes above the tapped one would pull it off the screen: its heading stays under the finger. */
function keepInPlace(head: HTMLElement) {
  if (!window.matchMedia('(max-width: 899px)').matches) return;
  const top = head.getBoundingClientRect().top;
  const until = performance.now() + FOLD + 80;
  let on = true;
  const stop = () => {
    on = false;
    for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.removeEventListener(t, stop, true);
  };
  for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.addEventListener(t, stop, { capture: true, passive: true });
  requestAnimationFrame(function hold() {
    if (!on) return;
    const d = head.getBoundingClientRect().top - top;
    if (Math.abs(d) > 0.5) window.scrollBy({ top: d, behavior: 'instant' });
    if (performance.now() < until) requestAnimationFrame(hold);
    else stop();
  });
}

export default function FilmesChart({ slice, context }: { slice: PrismicData; context: Record<string, unknown> }) {
  const { title, description, site, sessions } = slice.primary as { title: string; description: string; site: string; sessions: Session[] };
  const [now] = useState(() => Number(context.now) || Date.now());
  const id = useId();
  const last = sessions.length - 1;
  const next = nextIndex(sessions, now);
  const clamp = (first: number) => Math.max(0, Math.min(sessions.length - BARS, first));
  // the session before the next one opens the card, so it shows where the programme is
  const today = clamp(next < 0 ? last : next - 1);
  const [first, setFirst] = useState(today);
  const [open, setOpen] = useState(next < 0 ? last : next);

  const choose = (i: number, head: HTMLElement) => {
    if (i !== open) keepInPlace(head);
    setOpen(i);
    ringBar(i - first);
  };
  // a control with nowhere to go stays in the tab order and says so: disabling it would drop the keyboard's place
  const resting = next < 0 ? last : next;
  const stuck = { back: first === 0, today: first === today && open === resting, on: first >= sessions.length - BARS };
  const turn = (to: number, blocked: boolean) => {
    if (blocked) return;
    const f = clamp(to);
    setFirst(f);
    const o = f === today ? resting : to > first ? f : f + BARS - 1;
    setOpen(o);
    ringBar(o - f);
  };

  return (
    <section className={cx(s.Filmes, s.Chart)} data-slice-type={slice.slice_type}>
      <div className={s.Head}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <div className={s.Card}>
        <ol className={s.Bars}>
          {sessions.slice(first, first + BARS).map((x, k) => {
            const i = first + k;
            const on = i === open;
            const film = x.films[0];
            return (
              <li key={k} className={s.Bar} data-bar={k} data-open={on || undefined}>
                <h3 className={s.BarHead}>
                  <button type="button" aria-expanded={on} aria-controls={`${id}-${k}`} onClick={(e) => choose(i, e.currentTarget)}>
                    <span className={s.BarDate}>{shortDate(x)}</span>
                    <span className={s.BarName}>{on ? x.title : x.short}</span>
                  </button>
                </h3>
                <div id={`${id}-${k}`} className={s.BarBody} inert={!on}>
                  <div>
                    <p className={s.BarLead}>{x.headline}</p>
                    <p>{x.reading}</p>
                    <p className={s.BarFacts}>
                      {WHEN[momentOf(sessions, i, next, now)]}, {weekday(x)}, {longDate(x)}, às {hour(x)} (horário de Brasília). {x.films.length > 1 ? 'Sessão dupla' : `${film.director}, ${film.year}, ${film.minutes} min`}, {rating(film.rating)}.
                    </p>
                    <a href={sessionUrl(site, x)} target="_blank" rel="noreferrer">
                      Abrir a sessão no site
                    </a>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <div className={s.Pluge}>
          <button type="button" className={s.PlugeBack} onClick={() => turn(first - BARS, stuck.back)} aria-disabled={stuck.back}>
            Anteriores
          </button>
          <button type="button" className={s.PlugeToday} onClick={() => turn(today, stuck.today)} aria-disabled={stuck.today}>
            Hoje
          </button>
          <button type="button" className={s.PlugeOn} onClick={() => turn(first + BARS, stuck.on)} aria-disabled={stuck.on}>
            Seguintes
          </button>
          <p aria-live="polite">
            Sessões {first + 1} a {first + BARS} de {sessions.length}
          </p>
        </div>
      </div>
    </section>
  );
}
