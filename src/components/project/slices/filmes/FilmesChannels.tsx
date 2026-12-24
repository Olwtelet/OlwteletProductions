'use client';
// "Cinco canais": the published site on a TV, one page per channel. Changing channel does what the opening's TV does: the
// picture shrinks to a line of light and the next one opens from it. On a phone the screen is the phone's own capture.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { FilmesImage, type FilmesPicture } from './FilmesImage';
import s from './filmes.module.css';

interface Channel {
  name: string;
  text: string;
  image: FilmesPicture;
}
/** ms for the picture to shrink to the line */
const SHRINK = 150;

export default function FilmesChannels({ slice }: { slice: PrismicData }) {
  const { title, description, channels } = slice.primary as { title: string; description: string; channels: Channel[] };
  const [channel, setChannel] = useState(0);
  const [shown, setShown] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();

  useEffect(() => {
    if (channel === shown) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShown(channel), calm ? 0 : SHRINK);
    return () => window.clearTimeout(timer);
  }, [channel, shown]);

  const tune = (i: number, focus = false) => {
    const to = (i + channels.length) % channels.length;
    setChannel(to);
    if (focus) tabs.current[to]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowDown: channel + 1, ArrowRight: channel + 1, ArrowUp: channel - 1, ArrowLeft: channel - 1, Home: 0, End: channels.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    tune(to, true);
  };

  return (
    <section className={cx(s.Filmes, s.Channels)} data-slice-type={slice.slice_type}>
      <div className={s.Head}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <div className={s.Set}>
        <div className={s.Tube} data-switching={channel !== shown || undefined} id={`${id}-tela`} role="tabpanel" aria-labelledby={`${id}-${shown}`} aria-describedby={`${id}-texto`} onClick={() => tune(channel + 1)}>
          <div className={s.Picture}>
            {channels.map((c, i) => (
              <div key={c.name} data-shown={i === shown || undefined} aria-hidden={i !== shown}>
                <FilmesImage image={c.image} sizes="(min-width: 1024px) 64vw, 100vw" />
              </div>
            ))}
          </div>
        </div>
        <div className={s.Dial} role="tablist" aria-label="Canais" aria-orientation="vertical">
          {channels.map((c, i) => (
            <button
              key={c.name}
              ref={(el) => void (tabs.current[i] = el)}
              type="button"
              role="tab"
              id={`${id}-${i}`}
              className={s.Position}
              aria-selected={i === channel}
              aria-controls={`${id}-tela`}
              tabIndex={i === channel ? 0 : -1}
              onClick={() => tune(i)}
              onKeyDown={onKey}
            >
              <span className={s.Number}>{i + 1}</span>
              <span className={s.PositionName}>{c.name}</span>
            </button>
          ))}
        </div>
        <div className={s.Guide} id={`${id}-texto`} aria-live="polite">
          {channels.map((c, i) => (
            <p key={c.name} data-shown={i === channel || undefined} aria-hidden={i !== channel}>
              <strong>{c.name}</strong>
              {c.text}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
