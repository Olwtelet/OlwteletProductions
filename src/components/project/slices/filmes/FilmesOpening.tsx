'use client';
// The hero of the Filmes page: the opening of the site itself, live. It plays once when the page opens, can be held and
// dragged to any instant (the text beside the control says what is happening there), and at rest the lamp behind the name
// follows the pointer. The picture is the site's scene (scene/stage.worker.ts), the sound its own score (score.ts).
// Without WebGL2, or on a GPU too slow for it, the last frame stays as a still picture. With reduced motion nothing plays by
// itself: the scene waits at its last frame.
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { audioEngine } from '@/components/providers/audioEngine';
import { cx } from '@/lib/cx';
import { ROUTES } from '@/lib/theme';
import { FilmesImage, type FilmesPicture } from './FilmesImage';
import { openingScore } from './score';
import { MARKS, OPENING_END, STILL_AT } from './scene/protocol';
import { useScene } from './scene/useScene';
import s from './filmes.module.css';

/** what is on screen from each instant on */
const STORY: ReadonlyArray<readonly [number, string]> = [
  [0, 'Tela preta.'],
  [MARKS.on, 'Uma TV de tubo liga na carta de barras.'],
  [MARKS.slips, 'A carta perde o sincronismo.'],
  [MARKS.red, 'Uma lâmpada vermelha acende atrás do nome.'],
  [MARKS.green, 'Entra a verde. Onde as duas se cruzam, amarelo.'],
  [MARKS.blue, 'Entra a azul, e com ela o ciano, o magenta e o branco.'],
  [MARKS.breath, 'A luz baixa. No chão, dá para ler.'],
  [MARKS.almost, 'O nome acende sem o acento.'],
  [MARKS.off, 'A TV desliga num fio de luz.'],
  [MARKS.beam, 'Um pulso corre pelo fio.'],
  [MARKS.lock, 'Ele encontra o acento, e a luz sai em sete barras.'],
];
const storyAt = (t: number) => STORY.reduce((k, [at], i) => (t >= at ? i : k), 0);
/** ms the page's own transition takes to clear the screen: the TV waits for it */
const CURTAIN = 900;
/** ms without a first frame before the still picture shows; a scene that arrives later waits to be asked */
const PATIENCE = 3500;

type Phase = 'waiting' | 'playing' | 'held' | 'rest';

export default function FilmesOpening({ poster }: { poster: FilmesPicture }) {
  const { stage, status, awake, send } = useScene({ early: '0px' });
  const [phase, setPhase] = useState<Phase>('waiting');
  const [chapter, setChapter] = useState(0);
  const [heldAt, setHeldAt] = useState(0);
  const [late, setLate] = useState(false);
  const [clear, setClear] = useState(false);
  const range = useRef<HTMLInputElement>(null);
  const zero = useRef(0);
  const running = useRef(false);
  /** where to start once the stage is back in view */
  const asked = useRef<number | null>(null);
  const at = useRef(0);

  const show = useCallback((t: number) => {
    at.current = t;
    const el = range.current;
    if (el) {
      el.value = String(t);
      el.style.setProperty('--p', `${Math.min(100, (t / OPENING_END) * 100)}%`);
    }
    setChapter(storyAt(t));
  }, []);

  const play = useCallback(
    (from: number) => {
      zero.current = performance.timeOrigin + performance.now() - from * 1000;
      send({ type: 'run', zero: zero.current });
      void openingScore.play(zero.current);
      running.current = true;
      setPhase('playing');
    },
    [send],
  );
  /** everything has landed: the scene at its last frame, the control at its end */
  const rest = useCallback(() => {
    running.current = false;
    show(OPENING_END);
    setPhase('rest');
  }, [show]);
  const hold = useCallback(
    (t: number) => {
      const over = t >= OPENING_END - 0.05;
      openingScore.stop();
      send({ type: 'hold', t: over ? STILL_AT : t });
      if (over) return rest();
      running.current = false;
      show(t);
      setHeldAt(t);
      setPhase('held');
    },
    [send, show, rest],
  );

  useEffect(() => {
    openingScore.prefetch();
    // the page's track started with the click that brought the visitor here: silence before the TV comes on
    if (window.location.pathname !== ROUTES.contact && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) openingScore.expect();
    const timer = window.setTimeout(() => setClear(true), CURTAIN);
    return () => {
      window.clearTimeout(timer);
      openingScore.stop(0.4);
    };
  }, []);

  // patience is counted while the stage is looked at: a tab opened behind plays when the visitor gets to it
  useEffect(() => {
    if (phase !== 'waiting' || late) return;
    const timer = window.setTimeout(() => (awake ? setLate(true) : openingScore.stop()), PATIENCE);
    return () => window.clearTimeout(timer);
  }, [phase, awake, late]);
  // it will not start by itself: the track the page made room for comes back
  useEffect(() => {
    if (phase === 'waiting' && (late || status === 'failed')) openingScore.stop();
  }, [phase, late, status]);

  // the first run: when the scene is ready and in view
  useEffect(() => {
    if (status !== 'ready' || phase !== 'waiting' || !awake || !clear) return;
    if (late || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      send({ type: 'hold', t: STILL_AT });
      rest();
    } else play(0);
  }, [status, phase, awake, clear, late, play, send, rest]);

  // out of view, another tab, or the contact modal: the opening is over
  useEffect(() => {
    if (awake || phase !== 'playing') return;
    openingScore.stop(0.3);
    send({ type: 'hold', t: STILL_AT });
    rest();
  }, [awake, phase, send, rest]);

  useEffect(() => {
    if (phase !== 'playing') return;
    // the browser may only allow sound in the middle of it, at the visitor's first click: the score joins there
    const unsubscribe = audioEngine.subscribe(() => {
      if (audioEngine.isRunning()) void openingScore.play(zero.current);
    });
    let id = requestAnimationFrame(function tick() {
      if (!running.current) return;
      const t = (performance.timeOrigin + performance.now() - zero.current) / 1000;
      if (t >= OPENING_END) return rest();
      show(t);
      id = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(id);
      unsubscribe();
    };
  }, [phase, show, rest]);

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    send({ type: 'lamp', x: ((e.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((e.clientY - box.top) / box.height) * 2 });
  };
  const letGo = () => send({ type: 'lamp', x: 0, y: 0 });

  const toggle = () => {
    if (phase === 'playing') return hold(at.current);
    const from = phase === 'held' ? at.current : 0;
    if (awake) return play(from);
    // the control is on screen but the stage is not: back up to it, and it starts there
    asked.current = from;
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  useEffect(() => {
    if (!awake || asked.current === null) return;
    const from = asked.current;
    asked.current = null;
    play(from);
  }, [awake, play]);
  const live = status === 'ready' && phase !== 'waiting';
  const label = phase === 'playing' ? 'Pausar' : phase === 'held' ? 'Continuar' : 'Rever com som';

  return (
    <div className={cx(s.Filmes, s.Opening)}>
      <div
        ref={stage}
        className={cx(s.Stage, live && s.Stage__Live, (status === 'failed' || (late && !live)) && s.Stage__Still)}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={letGo}
        onPointerCancel={letGo}
      >
        <FilmesImage image={poster} sizes="100vw" eager />
      </div>
      {status !== 'failed' && (
        <div className={s.Deck} data-live={live || undefined}>
          <button type="button" className={s.Key} onClick={toggle} disabled={!live}>
            {label}
          </button>
          <input
            ref={range}
            type="range"
            className={s.Scrub}
            min={0}
            max={OPENING_END}
            step={0.1}
            defaultValue={0}
            disabled={!live}
            aria-label="Instante da abertura"
            // while it runs only the change of chapter is news; in the visitor's hand every step says where it is
            aria-valuetext={phase === 'held' ? `${heldAt.toFixed(1).replace('.', ',')} s: ${STORY[chapter][1]}` : STORY[chapter][1]}
            onChange={(e) => hold(Number(e.currentTarget.value))}
          />
          <p className={s.DeckText}>
            {live && (phase === 'rest' ? <span className={s.HoverOnly}>Mova o cursor sobre o nome: a lâmpada vai junto.</span> : STORY[chapter][1])}
            {live && phase === 'rest' && <span className={s.TouchOnly}>{STORY[STORY.length - 1][1]}</span>}
          </p>
        </div>
      )}
    </div>
  );
}
