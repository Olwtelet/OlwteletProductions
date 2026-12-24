'use client';
// The way in: the site's own ENTRAR ticket, filled in with the next session of the programme. The stub comes loose under the
// pointer (or the keyboard's focus).
import { useState } from 'react';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { hour, longDate, momentOf, nextIndex, onWeekday, sessionUrl, weekday, type Session } from './schedule';
import s from './filmes.module.css';

export default function FilmesTicket({ slice, context }: { slice: PrismicData; context: Record<string, unknown> }) {
  const { description, site, sessions } = slice.primary as { description: string; site: string; sessions: Session[] };
  const [now] = useState(() => Number(context.now) || Date.now());
  const i = nextIndex(sessions, now);
  const next = i < 0 ? null : sessions[i];
  const moment = next && momentOf(sessions, i, i, now);
  let title = 'Veja a programação no site.';
  if (next) title = moment === 'on' ? `A sala está aberta desde as ${hour(next)}.` : `A sala abre ${moment === 'today' ? 'hoje' : onWeekday(next)}, às ${hour(next)}.`;
  return (
    <section className={cx(s.Filmes, s.End)} data-slice-type={slice.slice_type}>
      <div className={s.Head}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <a className={s.Ticket} href={site} target="_blank" rel="noreferrer">
        <span className={s.TicketBody}>
          <span className={s.TicketName}>{next ? next.title : 'Filmes HD Online Grátis'}</span>
          <span className={s.TicketFacts}>
            {next ? (
              <>
                <span>
                  {weekday(next)}, {longDate(next)}
                </span>
                <span>{hour(next)}, horário de Brasília</span>
                <span>{next.room}, no Discord</span>
              </>
            ) : (
              <span>Sala 24, no Discord</span>
            )}
          </span>
        </span>
        <span className={s.TicketStub}>
          Entrar no site
          <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <path d="M3 12h17M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" />
          </svg>
        </span>
      </a>
      <p className={s.More}>
        {next && (
          <a href={sessionUrl(site, next)} target="_blank" rel="noreferrer">
            Página desta sessão
          </a>
        )}
        <a href={`${site}programacao/`} target="_blank" rel="noreferrer">
          Programação completa
        </a>
        <a href={`${site}rss.xml`} target="_blank" rel="noreferrer">
          Programação por RSS
        </a>
      </p>
    </section>
  );
}
