// The programme of Filmes HD Online Grátis (src/content/filmes-programacao.json, copied by scripts/brand/sync-filmes.mjs)
// against the clock. Same rules as the site: São Paulo time whatever the visitor's zone, and a session lasts until its own
// `end`, or midnight. `now` comes from the server with the page, so the first render is the same on both sides.
export interface Session {
  slug: string;
  title: string;
  short: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  /** YYYY-MM-DDTHH:MM, when it does not end at midnight */
  end: string | null;
  room: string;
  headline: string;
  reading: string;
  films: Array<{ year: number; director: string; minutes: number; rating: string }>;
}

const DAY = 86_400_000;
const noon = (date: string) => new Date(`${date}T12:00:00Z`);
const format = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { ...o, timeZone: 'UTC' });
const WEEKDAY = format({ weekday: 'long' });
const LONG = format({ day: 'numeric', month: 'long' });

/** YYYY-MM-DDTHH:MM in São Paulo */
export function saoPaulo(now: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(now).replace(' ', 'T');
}
const endOf = (x: Session) => x.end ?? `${new Date(noon(x.date).getTime() + DAY).toISOString().slice(0, 10)}T00:00`;
/** index of the session that is on or comes next; -1 when the programme known here is over */
export function nextIndex(sessions: readonly Session[], now: number): number {
  const at = saoPaulo(now);
  return sessions.findIndex((x) => endOf(x) > at);
}

export type Moment = 'over' | 'on' | 'today' | 'next' | 'later';
/** where a session stands, in the words the site itself uses for it (WHEN); `next` is nextIndex() */
export function momentOf(sessions: readonly Session[], i: number, next: number, now: number): Moment {
  const at = saoPaulo(now);
  const x = sessions[i];
  if (endOf(x) <= at) return 'over';
  if (`${x.date}T${x.time}` <= at) return 'on';
  if (x.date === at.slice(0, 10)) return 'today';
  return i === next ? 'next' : 'later';
}
export const WHEN: Record<Moment, string> = { over: 'Já exibida', on: 'Sessão em curso', today: 'Sessão de hoje', next: 'Próxima sessão', later: 'Agendada' };

/** 26/12 */
export const shortDate = (x: Session) => `${x.date.slice(8)}/${x.date.slice(5, 7)}`;
/** sábado */
export const weekday = (x: Session) => WEEKDAY.format(noon(x.date));
/** 26 de dezembro */
export const longDate = (x: Session) => LONG.format(noon(x.date));
/** 20h30, 20h */
export const hour = (x: Session) => x.time.replace(':', 'h').replace(/h00$/, 'h');
/** "no sábado", "na terça-feira" */
export const onWeekday = (x: Session) => `${/^(sábado|domingo)$/.test(weekday(x)) ? 'no' : 'na'} ${weekday(x)}`;
export const sessionUrl = (site: string, x: Session) => `${site}sessoes/${x.slug}/`;
/** "14 anos", "livre" */
export const rating = (r: string) => (r === 'L' ? 'livre' : `${r} anos`);
