'use client';
// "Junte as três luzes": the idea of the opening in the visitor's hands. The name is a cut in a wall with a red, a green and
// a blue lamp behind it; here the lamps start apart and each one is dragged. Two that meet stay together and add up (red
// with green is yellow), a pair moves as one, and when the third arrives the name closes in white. From that instant it is
// the opening's own script that goes on (scene/stage.worker.ts, "joined"): the TV goes off, a pulse runs down the line, finds
// the missing accent, and the light leaves it in seven bars.
// Dragging is not the only way: a click, a tap or Enter on a lamp sends it to the nearest one, and the arrow keys move it.
// Without WebGL2 the same three copies are drawn by the page, and the end is the still picture of the opening's last frame.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { audioEngine } from '@/components/providers/audioEngine';
import type { PrismicData } from '@/lib/types';
import { cx } from '@/lib/cx';
import { FilmesImage, type FilmesPicture } from './FilmesImage';
import { LampTones, openingScore, ringBar } from './score';
import { MARKS, STILL_AT, type Offsets, type SceneView } from './scene/protocol';
import { useScene } from './scene/useScene';
import s from './filmes.module.css';

const LAMPS = ['vermelha', 'verde', 'azul'] as const;
const BIT = [1, 2, 4];
/** the seven sums of three lights, in the order of the test card */
const BARS = [
  { sum: 7, name: 'branco', from: 'as três' },
  { sum: 3, name: 'amarelo', from: 'vermelha e verde' },
  { sum: 6, name: 'ciano', from: 'verde e azul' },
  { sum: 2, name: 'verde', from: 'só a verde' },
  { sum: 5, name: 'magenta', from: 'vermelha e azul' },
  { sum: 1, name: 'vermelho', from: 'só a vermelha' },
  { sum: 4, name: 'azul', from: 'só a azul' },
] as const;
const COUNT = ['nenhuma', 'uma', 'duas', 'três', 'quatro'];
const barOf = (sum: number) => BARS.findIndex((b) => b.sum === sum);

interface Layout {
  name: 'larga' | 'alta';
  start: Offsets;
  /** the name on the wall: half its mask's width and height, and where the accent falls in the mask (0 to 1) */
  half: readonly [number, number];
  accent: readonly [number, number];
  /** how much of the stage the name takes, and how far above the middle it sits (FORMATOS in cena.js, and formatOf in the worker) */
  fill: readonly [number, number];
  rise: number;
}
const WIDE: Layout = { name: 'larga', start: [-1.5, 0.35, 1.35, -0.5, 0.2, 0.95], half: [5, 1.4893], accent: [0.7431, 0.5153], fill: [0.76 * 0.9, 0.47], rise: 0.1 };
const TALL: Layout = { name: 'alta', start: [-0.75, 0.85, 0.8, -0.35, 0.1, 2.1], half: [3.3, 2.5137], accent: [0.5091, 0.6329], fill: [0.86 * 0.84, 0.5], rise: 0.05 };
/** the wall on the stage before the scene answers, and without it: seen straight on, with no glass in between */
function flatView(L: Layout, aspect: number): SceneView {
  const wide = 1.045 * Math.max((L.half[0] * 2 * 0.953) / L.fill[0], ((L.half[1] * 2 * 0.92) / L.fill[1]) * aspect);
  const high = wide / aspect;
  return { ax: 0.5 + ((L.accent[0] - 0.5) * 2 * L.half[0]) / wide, ay: 0.5 - L.rise + ((L.accent[1] - 0.5) * 2 * L.half[1]) / high, ux: 1 / wide, uy: -1 / high };
}
/** below this width/height the scene uses its tall format */
const TALL_BELOW = 0.9;

/** wall units at which two lamps meet, and never less than this many pixels */
const MEET = 0.36;
const MEET_PX = 24;
const STEP = 0.14;
const PAIRS = [
  [0, 1],
  [1, 2],
  [0, 2],
] as const;

type Phase = 'apart' | 'joining' | 'joined' | 'rest';
const now = () => performance.timeOrigin + performance.now();
const join = (list: readonly string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`);

export default function FilmesConverge({ slice }: { slice: PrismicData }) {
  const { title, description, still } = slice.primary as { title: string; description: string; still: FilmesPicture };
  const [phase, setPhase] = useState<Phase>('apart');
  /** the lamp each lamp travels with (the lowest of its group) */
  const [group, setGroup] = useState<readonly number[]>([0, 1, 2]);
  const [made, setMade] = useState<readonly number[]>([1, 2, 4]);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [holding, setHolding] = useState(false);

  const handles = useRef<Array<HTMLButtonElement | null>>([]);
  const copies = useRef<Array<HTMLDivElement | null>>([]);
  const reset = useRef<HTMLButtonElement>(null);
  const tones = useRef<LampTones | null>(null);
  const joinedAt = useRef(0);
  /** the live state of the lamps: read and written once a frame, never rendered by React */
  const live = useRef({ phase: 'apart' as Phase, pos: [...WIDE.start] as Offsets, goal: [...WIDE.start] as Offsets, group: [0, 1, 2], drag: null as null | { id: number; lamp: number; dx: number; dy: number; x: number; y: number; moved: boolean }, travel: -1, returning: false, frame: 0, last: 0, layout: WIDE, view: flatView(WIDE, 16 / 9), told: false });

  const { stage, status, view, awake, send } = useScene({ lights: () => [...live.current.pos] as Offsets, early: '50% 0px' });

  const go = useCallback((p: Phase) => {
    live.current.phase = p;
    setPhase(p);
  }, []);
  const members = (lamp: number) => [0, 1, 2].filter((i) => live.current.group[i] === live.current.group[lamp]);
  const sumOf = (list: readonly number[]) => list.reduce((n, i) => n | BIT[i], 0);

  /* -------------------------------------------------------------- one frame */
  const place = useCallback(() => {
    const L = live.current;
    const v = L.view;
    for (let i = 0; i < 3; i++) {
      const x = v.ax + L.pos[i * 2] * v.ux;
      const y = v.ay + L.pos[i * 2 + 1] * v.uy;
      const h = handles.current[i];
      if (h) {
        h.style.left = `${x * 100}%`;
        h.style.top = `${y * 100}%`;
      }
      const c = copies.current[i];
      if (c) {
        const [w, t] = [2 * L.layout.half[0] * v.ux, -2 * L.layout.half[1] * v.uy];
        c.style.width = `${w * 100}%`;
        c.style.height = `${t * 100}%`;
        c.style.left = `${(x - L.layout.accent[0] * w) * 100}%`;
        c.style.top = `${(y - L.layout.accent[1] * t) * 100}%`;
      }
    }
  }, []);

  const distances = () => {
    const { pos, group: g } = live.current;
    return [0, 1, 2].map((i) => {
      let d = Infinity;
      for (let j = 0; j < 3; j++) if (g[j] !== g[i]) d = Math.min(d, Math.hypot(pos[i * 2] - pos[j * 2], pos[i * 2 + 1] - pos[j * 2 + 1]));
      return d === Infinity ? 0 : d;
    });
  };
  const nearest = (lamp: number) => {
    const { pos, group: g } = live.current;
    let best = -1;
    let d = Infinity;
    for (let j = 0; j < 3; j++) {
      if (g[j] === g[lamp]) continue;
      const e = Math.hypot(pos[lamp * 2] - pos[j * 2], pos[lamp * 2 + 1] - pos[j * 2 + 1]);
      if (e < d) [best, d] = [j, e];
    }
    return { lamp: best, d };
  };

  const finish = useCallback(() => {
    const L = live.current;
    L.pos = [0, 0, 0, 0, 0, 0];
    place();
    send({ type: 'guns', offsets: L.pos });
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const zero = now() - (calm ? STILL_AT : MARKS.joined) * 1000;
    send({ type: 'joined', zero });
    if (calm) go('rest');
    else {
      joinedAt.current = zero;
      go('joined');
      void openingScore.play(zero);
    }
  }, [go, place, send]);

  const tick = useCallback(
    (at: number) => {
      const L = live.current;
      const dt = Math.min(0.05, L.last ? (at - L.last) / 1000 : 0.016);
      L.last = at;
      let far = 0;
      for (let i = 0; i < 6; i++) {
        const mine = L.drag && L.group[i >> 1] === L.group[L.drag.lamp];
        const speed = mine ? 40 : L.phase === 'joining' ? 9 : L.travel >= 0 ? 7 : 12;
        L.pos[i] += (L.goal[i] - L.pos[i]) * (1 - Math.exp(-dt * speed));
        far = Math.max(far, Math.abs(L.goal[i] - L.pos[i]));
      }
      if (L.phase === 'apart') {
        // any two lights that touch are one from then on, also when nobody holds them any more (a flick, two quick clicks)
        const unit = Math.abs(L.view.ux) * (stage.current?.clientWidth ?? 1000);
        const meet = Math.max(MEET, MEET_PX / unit);
        const off = (i: number) => Math.hypot(L.goal[i * 2] - L.pos[i * 2], L.goal[i * 2 + 1] - L.pos[i * 2 + 1]);
        const touching = ([i, j]: readonly [number, number]) => Math.hypot(L.pos[i * 2] - L.pos[j * 2], L.pos[i * 2 + 1] - L.pos[j * 2 + 1]) <= meet;
        // sent back to their places, they first have to come apart
        if (L.returning) L.returning = PAIRS.some(touching);
        for (const [i, j] of L.returning ? [] : PAIRS) {
          if (L.group[i] === L.group[j] || !touching([i, j])) continue;
          // they stay with the one in hand, or with the one that was standing still
          const held = L.drag ? L.group[L.drag.lamp] : -1;
          const anchor = L.group[i] === held ? i : L.group[j] === held ? j : off(i) < off(j) ? i : j;
          const [gx, gy] = [L.goal[anchor * 2], L.goal[anchor * 2 + 1]];
          const both = [L.group[i], L.group[j]];
          const to = Math.min(...both);
          L.group = L.group.map((g) => (both.includes(g) ? to : g));
          for (let k = 0; k < 3; k++) if (L.group[k] === to) [L.goal[k * 2], L.goal[k * 2 + 1]] = [gx, gy];
          L.travel = -1;
          const sum = sumOf(members(i));
          setGroup(L.group);
          setMade((m) => (m.includes(sum) ? m : [...m, sum]));
          ringBar(barOf(sum));
          if (sum === 7) {
            L.drag = null;
            setHolding(false);
            tones.current?.release(0.4);
            L.goal = [0, 0, 0, 0, 0, 0];
            go('joining');
            break;
          }
        }
        tones.current?.tune(distances());
      }
      place();
      send({ type: 'guns', offsets: [...L.pos] as Offsets });
      if (L.phase === 'joining' && far < 0.004) {
        L.frame = 0;
        finish();
        return;
      }
      if (far < 0.002 && !L.drag) {
        L.frame = 0;
        L.travel = -1;
        return;
      }
      L.frame = requestAnimationFrame(tick);
    },
    [finish, go, place, send, stage], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const run = useCallback(() => {
    const L = live.current;
    if (L.frame) return;
    L.last = 0;
    L.frame = requestAnimationFrame(tick);
  }, [tick]);

  /* -------------------------------------------------------------- the stage and its shape */
  /** a place on the wall, brought inside the stage */
  const inside = (x: number, y: number): [number, number] => {
    const v = live.current.view;
    return [(Math.max(0.05, Math.min(0.95, v.ax + x * v.ux)) - v.ax) / v.ux, (Math.max(0.07, Math.min(0.93, v.ay + y * v.uy)) - v.ay) / v.uy];
  };
  /** the stage changed shape (a phone was turned): no lamp may be left where nobody can reach it */
  const bringIn = () => {
    const L = live.current;
    if (L.phase !== 'apart') return;
    for (const list of [L.pos, L.goal]) for (let i = 0; i < 3; i++) [list[i * 2], list[i * 2 + 1]] = inside(list[i * 2], list[i * 2 + 1]);
    run();
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => {
      const L = live.current;
      const aspect = el.clientWidth / Math.max(1, el.clientHeight);
      const next = aspect < TALL_BELOW ? TALL : WIDE;
      // once the scene runs, the wall is where it says
      if (!L.told || next !== L.layout) L.view = flatView(next, aspect);
      if (next !== L.layout || !el.dataset.placed) {
        L.layout = next;
        if (L.phase === 'apart' && new Set(L.group).size === 3) {
          L.pos = [...next.start] as Offsets;
          L.goal = [...next.start] as Offsets;
        }
        setLayout(next);
      }
      el.dataset.placed = 'true';
      bringIn();
      place();
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [place, stage]);
  // the scene is gone: the page draws the wall again, straight on
  useEffect(() => {
    const el = stage.current;
    if (status !== 'failed' || !el) return;
    live.current.told = false;
    live.current.view = flatView(live.current.layout, el.clientWidth / Math.max(1, el.clientHeight));
    place();
  }, [status, place, stage]);
  // the copies exist once the layout is known
  useEffect(place, [layout, place, status]);
  useEffect(() => {
    if (!view) return;
    live.current.view = view;
    live.current.told = true;
    bringIn();
    place();
    if (live.current.phase === 'apart') send({ type: 'guns', offsets: live.current.pos });
  }, [view, place, send]);

  useEffect(() => {
    const L = live.current;
    tones.current = new LampTones();
    return () => {
      cancelAnimationFrame(L.frame);
      L.frame = 0;
      tones.current?.dispose();
      openingScore.stop(0.3);
    };
  }, []);

  // the opening goes on by itself; when it lands, or leaves the screen, the board is the visitor's again
  useEffect(() => {
    if (phase !== 'joined') return;
    if (!awake) {
      openingScore.stop(0.3);
      go('rest');
      return;
    }
    const timer = window.setTimeout(() => go('rest'), (MARKS.rest - MARKS.joined) * 1000);
    // joined by the visit's very first gesture: the browser lets the sound go at its end, and the score joins there
    const unsubscribe = audioEngine.subscribe(() => {
      if (audioEngine.isRunning()) void openingScore.play(joinedAt.current);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [phase, awake, go]);

  // two lamps are one: the keyboard goes on with the one that is left
  useEffect(() => {
    const i = handles.current.indexOf(document.activeElement as HTMLButtonElement);
    if (i >= 0 && group[i] !== i) handles.current[group[i]]?.focus({ preventScroll: true });
  }, [group]);
  // whoever joined the lights from the keyboard is left on a lamp that no longer answers: on to the next thing to do
  useEffect(() => {
    if (phase === 'rest' && stage.current?.contains(document.activeElement)) reset.current?.focus({ preventScroll: true });
  }, [phase, stage]);

  /* -------------------------------------------------------------- hands */
  const wall = (e: PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    const v = live.current.view;
    return [((e.clientX - box.left) / box.width - v.ax) / v.ux, ((e.clientY - box.top) / box.height - v.ay) / v.uy];
  };
  const follow = (e: PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    send({ type: 'lamp', x: ((e.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((e.clientY - box.top) / box.height) * 2 });
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const L = live.current;
    if (L.phase === 'rest') return follow(e);
    if (L.phase !== 'apart' || L.drag || !e.isPrimary || e.button !== 0) return;
    const [x, y] = wall(e);
    const grip = (e.target as Element).closest<HTMLElement>('[data-lamp]');
    let lamp = grip ? Number(grip.dataset.lamp) : -1;
    if (lamp < 0) {
      // a finger on the picture scrolls the page; the mouse takes the nearest lamp from anywhere
      if (e.pointerType !== 'mouse') return;
      const d = [0, 1, 2].map((i) => Math.hypot(L.pos[i * 2] - x, L.pos[i * 2 + 1] - y));
      lamp = d.indexOf(Math.min(...d));
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    audioEngine.unlock();
    L.travel = -1;
    L.drag = { id: e.pointerId, lamp, dx: L.pos[lamp * 2] - x, dy: L.pos[lamp * 2 + 1] - y, x: e.clientX, y: e.clientY, moved: false };
    setHolding(true);
    tones.current?.hold(members(lamp));
    run();
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const L = live.current;
    if (L.phase === 'rest') return follow(e);
    // one hand at a time: a second finger does not take the first one's lamp
    if (!L.drag || e.pointerId !== L.drag.id) return;
    // the button came up where the page could not see it
    if (e.pointerType === 'mouse' && e.buttons === 0) return drop();
    if (!L.drag.moved && Math.hypot(e.clientX - L.drag.x, e.clientY - L.drag.y) > 5) L.drag.moved = true;
    if (!L.drag.moved) return;
    const [x, y] = wall(e);
    aim(L.drag.lamp, x + L.drag.dx, y + L.drag.dy);
    run();
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const L = live.current;
    if (L.phase === 'rest') {
      if (e.pointerType !== 'mouse') send({ type: 'lamp', x: 0, y: 0 });
      return;
    }
    const d = L.drag;
    if (!d || e.pointerId !== d.id) return;
    drop();
    if (!d.moved && e.type === 'pointerup') glide(d.lamp);
  };
  const drop = () => {
    live.current.drag = null;
    setHolding(false);
    tones.current?.release();
  };
  useEffect(() => {
    const lost = () => live.current.drag && drop();
    window.addEventListener('blur', lost);
    return () => window.removeEventListener('blur', lost);
  }, []);
  /** a lamp and the ones that travel with it, inside the stage */
  const aim = (lamp: number, x: number, y: number) => {
    const L = live.current;
    const [gx, gy] = inside(x, y);
    for (const i of members(lamp)) [L.goal[i * 2], L.goal[i * 2 + 1]] = [gx, gy];
  };
  const glide = (lamp: number) => {
    const L = live.current;
    if (L.phase !== 'apart') return;
    const to = nearest(lamp).lamp;
    if (to < 0) return;
    aim(lamp, L.pos[to * 2], L.pos[to * 2 + 1]);
    L.travel = lamp;
    run();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const L = live.current;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!by || L.phase !== 'apart') return;
    e.preventDefault();
    const lamp = Number(e.currentTarget.dataset.lamp);
    const k = e.shiftKey ? STEP * 4 : STEP;
    aim(lamp, L.goal[lamp * 2] + by[0] * k, L.goal[lamp * 2 + 1] + by[1] * k);
    L.travel = lamp;
    run();
  };
  // the pointer's own click is handled at pointerup; a click without a pointer is the keyboard or an assistive tool
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) glide(Number(e.currentTarget.dataset.lamp));
  };
  const again = () => {
    const L = live.current;
    openingScore.stop(0.5);
    L.group = [0, 1, 2];
    L.travel = -1;
    L.returning = true;
    L.goal = [...L.layout.start] as Offsets;
    setGroup(L.group);
    go('apart');
    run();
    handles.current[0]?.focus({ preventScroll: true });
    const top = stage.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top: top - 24, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  /* -------------------------------------------------------------- what it says */
  const mixed = BARS.filter((b) => !BIT.includes(b.sum));
  const missing = mixed.filter((b) => !made.includes(b.sum)).map((b) => b.name);
  const pairs = [0, 1, 2].filter((i) => group.filter((g) => g === group[i]).length === 2);
  const alone = [0, 1, 2].find((i) => !pairs.includes(i));
  let text = 'Três lâmpadas, três cópias do nome.';
  if (phase === 'apart' && pairs.length) text = `A ${LAMPS[pairs[0]]} com a ${LAMPS[pairs[1]]} dá ${BARS[barOf(sumOf(pairs))].name}. Falta a ${LAMPS[alone!]}.`;
  else if (phase === 'joining') text = 'As três no mesmo lugar dão branco.';
  else if (phase === 'joined') text = 'O nome fechou, mas falta o acento.';
  else if (phase === 'rest')
    text = missing.length
      ? `A luz entrou pelo acento e saiu em sete barras. Das quatro misturas, você já formou ${COUNT[mixed.length - missing.length]}. ${missing.length > 1 ? 'Faltam' : 'Falta'} ${join(missing)}: comece por outro par.`
      : 'A luz entrou pelo acento e saiu em sete barras. Você já formou as quatro misturas, e com elas as sete cores da carta.';

  return (
    <section className={cx(s.Filmes, s.Converge)} data-slice-type={slice.slice_type}>
      <div className={s.Head}>
        <h2 className={s.Title}>{title}</h2>
        <p className={s.Lede}>{description}</p>
      </div>
      <div
        ref={stage}
        className={cx(s.Stage, s.Stage__Game, status === 'ready' && s.Stage__Live, holding && s.Stage__Holding)}
        data-phase={phase}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onPointerLeave={() => live.current.phase === 'rest' && send({ type: 'lamp', x: 0, y: 0 })}
      >
        {status !== 'ready' && layout && (
          <div className={s.Copies} aria-hidden="true">
            {LAMPS.map((lamp, i) => (
              <div key={lamp} ref={(el) => void (copies.current[i] = el)} className={s.Copy} data-lamp-color={lamp} style={{ '--name': `url(/assets/filmes/nome-${layout.name}.webp)` } as CSSProperties} />
            ))}
            <div className={s.Finale}>
              <FilmesImage image={still} sizes="100vw" />
            </div>
          </div>
        )}
        {LAMPS.map((lamp, i) => {
          const together = [0, 1, 2].filter((j) => group[j] === group[i]);
          const sum = sumOf(together);
          return (
            <button
              key={lamp}
              ref={(el) => void (handles.current[i] = el)}
              type="button"
              className={s.Lamp}
              data-lamp={i}
              data-sum={sum}
              style={{ zIndex: together[0] === i ? 3 : 2 }}
              aria-disabled={phase !== 'apart' || undefined}
              tabIndex={together[0] === i && phase === 'apart' ? undefined : -1}
              aria-hidden={together[0] === i ? undefined : true}
              aria-label={together.length > 1 ? `Luzes ${join(together.map((j) => LAMPS[j]))}, juntas` : `Luz ${lamp}`}
              aria-describedby="filmes-luzes-como"
              onKeyDown={onKey}
              onClick={onClick}
            />
          );
        })}
      </div>
      <div className={s.Board}>
        <ol className={s.Sums}>
          {BARS.map((b) => (
            <li key={b.sum} data-sum={b.sum} data-made={made.includes(b.sum) || undefined}>
              <span className={s.SumName}>{b.name}</span>
              <span className={s.SumFrom}>{b.from}</span>
            </li>
          ))}
        </ol>
        <div className={s.BoardText}>
          <p aria-live="polite">{text}</p>
          {phase === 'rest' ? (
            <button type="button" ref={reset} className={s.Key} onClick={again}>
              Separar as luzes
            </button>
          ) : (
            <p id="filmes-luzes-como" className={s.How} data-gone={phase !== 'apart' || undefined}>
              Arraste, ou <span className={s.HoverOnly}>clique</span>
              <span className={s.TouchOnly}>toque</span> numa luz para ela ir sozinha até a mais próxima.
              <span className={s.Unseen}> No teclado, as setas movem a luz e Enter a leva até a mais próxima.</span>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
