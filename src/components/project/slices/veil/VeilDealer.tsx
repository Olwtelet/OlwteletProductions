'use client';
// The dealer of the match, in the five lights the game paints her in. The game's paintings share one drawing, so here they
// are laid over one another and cut into slanted strips (the 12° of the game's cuts): one figure, five lights. Choosing a
// light opens its strip over the whole stage; choosing it again cuts the figure back.
// Every strip is a polygon of four points at all times, so the browser can slide the cuts from one state to the other.
import { useState, type MouseEvent } from 'react';
import type { PrismicData } from '@/lib/types';
import { Steady } from './Steady';
import { VeilImage, type VeilPicture } from './VeilImage';
import s from './veil.module.css';

interface Light {
  id: string;
  name: string;
  image: VeilPicture;
  /** what the whole painting shows */
  alt: string;
  text: string;
}

/** tan(12°) */
const SLANT = 0.2126;

/** the left and right edge of each strip; a chosen light takes everything and the others wait, closed, on their own side */
function edges(i: number, chosen: number | null): [string, string] {
  const at = (n: number) => (n === 0 ? '(0% - var(--lean))' : n === 5 ? '(100% + var(--lean) + var(--gap))' : `var(--cut-${n})`);
  if (chosen === null) return [at(i), at(i + 1)];
  if (i === chosen) return [at(0), at(5)];
  return i < chosen ? [at(0), at(0)] : [at(5), at(5)];
}
/** `--cut-1` to `--cut-4` (CSS): where the strips meet, at half the stage's height; `--lean`: how far a cut leans to each
 *  side between there and the edge of the stage, in % of its width */
const strip = (i: number, chosen: number | null) => {
  const [l, r] = edges(i, chosen);
  return `polygon(calc(${l} + var(--lean)) 0%, calc(${r} + var(--lean) - var(--gap)) 0%, calc(${r} - var(--lean) - var(--gap)) 100%, calc(${l} - var(--lean)) 100%)`;
};

const caption = ({ name, text }: { name: string; text: string }) => (
  <>
    <strong className={s.Name}>{name}</strong>
    {text}
  </>
);

export default function VeilDealer({ slice }: { slice: PrismicData }) {
  const { title, description, alt, lights, rest } = slice.primary as { title: string; description: string; alt: string; lights: Light[]; rest: { name: string; text: string } };
  const [chosen, setChosen] = useState<number | null>(null);
  const choose = (i: number) => setChosen((c) => (c === i ? null : i));

  /** the picture answers to the pointer too; the buttons below are the way in for everyone else */
  const onStage = (e: MouseEvent<HTMLDivElement>) => {
    if (chosen !== null) return setChosen(null);
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left + (e.clientY - box.top - box.height / 2) * SLANT;
    const css = getComputedStyle(e.currentTarget);
    setChosen([1, 2, 3, 4].filter((n) => (parseFloat(css.getPropertyValue(`--cut-${n}`)) / 100) * box.width <= x).length);
  };
  const told = chosen === null ? rest : lights[chosen];

  return (
    <section className={s.Veil} data-slice-type={slice.slice_type}>
      <div className={s.CourtHead}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <div className={s.Stage} role="img" aria-label={chosen === null ? alt : lights[chosen].alt} onClick={onStage}>
        {lights.map(({ id, image }, i) => (
          <div key={id} className={s.Light} style={{ clipPath: strip(i, chosen), zIndex: i === chosen ? 1 : 0 }}>
            <VeilImage image={image} sizes="(min-width: 1920px) 1920px, (min-width: 768px) 100vw, 134vw" />
          </div>
        ))}
      </div>
      <div className={s.Lights} role="group" aria-label="As luzes da dealer">
        {lights.map(({ id, name }, i) => (
          <button key={id} type="button" className={s.Plate} aria-pressed={chosen === i} onClick={() => choose(i)}>
            {name}
          </button>
        ))}
      </div>
      <div className={s.LightText}>
        <Steady all={[rest, ...lights].map(caption)}>
          <p role="status">{caption(told)}</p>
        </Steady>
      </div>
    </section>
  );
}
