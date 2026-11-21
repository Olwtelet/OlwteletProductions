'use client';
// Background music: which loop plays on which page, and how one hands over to the next. Mounted ONCE, by SoundProvider
// itself (owner's request, 2026-11-21: the header sound control is gone, and this logic used to live inside it). It
// renders nothing.
//
// Tracks by page (target = the transition's destination as soon as a link is clicked, else the pathname):
//   /                         grid   (original)
//   /projetos/<uid>           project:<uid>, the project's own composition (projectTracks.ts); `project` if none
//   /companhia/*              other  (original)
//   /novidades                other; a post plays its project's composition
//   /contato, privacy, 404    keep what plays (the contact modal lowers it to 300 Hz); with nothing playing yet, the
//                             page under the modal's track, else the last one heard, else grid
//
// Handover rules (audio-clock automation, audioEngine.startLoop / stopLoop):
// - every request takes a new generation number; a loop whose download or decoding finishes after a newer request
//   (or a stop) is dropped before any source exists, so a late file can never start the previous page's music;
// - the outgoing loop fades out at once (CROSSFADE); the incoming one fades in as soon as it is decoded. Overlap exists
//   only inside that window: at most the incoming loop plus one fading out (a third request cuts the oldest short);
// - the same track on the next page keeps playing (no restart);
// - nothing starts before the context has run once (a loop queued on a suspended context would burst out at unlock);
// - a video playing with sound (clickOnly) stops the loop; it comes back when the video is muted.
import gsap from 'gsap';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { readUnder } from '@/components/contact/underContact';
import { NEWS_POSTS } from '@/content/novidades';
import { useAppStore } from '@/lib/store';
import { isUnder, pathSegments, projectUidFromPath, ROUTES } from '@/lib/theme';
import { audioEngine, CLIPS, type LoopDef, type LoopHandle } from './audioEngine';
import { PROJECT_TRACKS } from './projectTracks';

export type AudioInteractionMode = 'drag' | 'scroll';

/** seconds: outgoing fade, incoming fade when the incoming loop is ready at once, and from silence after a wait */
const CROSSFADE = 1.2;
const FADE_IN_FROM_SILENCE = 1.6;
const CUT = 0.08;
const LP_CONTACT = { hz: 300, seconds: 0.5 }; // original B
const LP_OPEN = { hz: 1e4, seconds: 2 }; // original F
const RATE_TWEEN = { duration: 0.3, ease: 'sine.out' }; // original I / j / D

const ORIGINAL_LOOPS: Record<'grid' | 'other' | 'project', LoopDef> = {
  grid: { id: 'grid', src: CLIPS.grid.src, modulation: 'original' },
  other: { id: 'other', src: CLIPS.other.src, modulation: 'original' },
  project: { id: 'project', src: CLIPS.project.src, modulation: 'original' },
};

export function loopDefFor(id: string): LoopDef | null {
  if (id in ORIGINAL_LOOPS) return ORIGINAL_LOOPS[id as keyof typeof ORIGINAL_LOOPS];
  if (id.startsWith('project:')) return PROJECT_TRACKS[id.slice('project:'.length)] ?? null;
  return null;
}

/** The loop of a page; null = keep whatever plays (contact, privacy policy, 404). Paths are compared by segment. */
export function trackForPath(target: string, hasCurrent: boolean, lastTrack: string, underPath: string | null): string | null {
  const seg = pathSegments(target);
  if (seg.length === 0 || (seg.length === 1 && seg[0] === 'index')) return 'grid';
  const uid = projectUidFromPath(target);
  if (uid) return PROJECT_TRACKS[uid] ? `project:${uid}` : 'project';
  if (isUnder(target, ROUTES.about)) return 'other';
  if (isUnder(target, ROUTES.news)) {
    const post = seg.length === 2 ? NEWS_POSTS.find((p) => p.slug === seg[1]) : undefined;
    return post && PROJECT_TRACKS[post.project] ? `project:${post.project}` : 'other';
  }
  if (hasCurrent) return null;
  // nothing playing yet (the audio was released on this page): the page under the contact modal, else the last loop
  if (underPath && pathSegments(underPath).join('/') !== seg.join('/')) {
    const t = trackForPath(underPath, false, lastTrack, null);
    if (t) return t;
  }
  return lastTrack;
}

export function SoundDirector({
  clickOnly,
  everRan,
  mode,
  setMode,
}: {
  clickOnly: boolean;
  everRan: boolean;
  mode: AudioInteractionMode;
  setMode: (m: AudioInteractionMode) => void;
}) {
  const engine = audioEngine;
  const pathname = usePathname() || '/';
  const transition = useAppStore((s) => s.transition);
  const current = useRef<LoopHandle | null>(null);
  /** the id the current loop answers: its own, or a composition it stands in for (the shared loop after a failure) */
  const served = useRef<string | null>(null);
  const outgoing = useRef<{ h: LoopHandle; at: number } | null>(null);
  const gen = useRef(0);
  const wanted = useRef<string | null>(null);
  const lastTrack = useRef('grid');
  const lastPagePath = useRef<string | null>(null);
  const pathRef = useRef(pathname);

  const lowpassFor = (path: string) => (path === ROUTES.contact ? LP_CONTACT.hz : LP_OPEN.hz);

  /** fade the current loop out now; a loop that was already fading out is cut short (two sources at most) */
  const retire = useCallback(
    (seconds: number) => {
      const ctx = engine.context;
      const h = current.current;
      current.current = null;
      served.current = null;
      if (!h || !ctx) return;
      if (outgoing.current) engine.stopLoop(outgoing.current.h, CUT);
      engine.stopLoop(h, seconds);
      outgoing.current = { h, at: ctx.currentTime };
      // the large decoded compositions are freed once they are no longer heard (their bytes stay cached)
      const id = h.def.id;
      window.setTimeout(() => {
        if (current.current?.def.id !== id && wanted.current !== id && id.startsWith('project:')) engine.release(id);
      }, (seconds + 0.5) * 1000);
    },
    [engine],
  );

  const stop = useCallback(() => {
    gen.current++;
    wanted.current = null;
    retire(CROSSFADE);
  }, [retire]);

  const request = useCallback(
    async (id: string) => {
      const cur = current.current;
      if (cur && !cur.stopping && (cur.def.id === id || served.current === id)) {
        // the same loop on the next page: it keeps playing; the scroll reverb and rate play of the previous page reset
        gsap.to(cur.wetGain.gain, { value: 0, duration: 0.3, delay: 0.3, ease: 'sine.out' });
        gsap.to(cur.dryGain.gain, { value: 1, duration: 0.3, delay: 0.3, ease: 'sine.out' });
        return;
      }
      if (wanted.current === id) return; // already on its way
      const g = ++gen.current;
      wanted.current = id;
      retire(CROSSFADE);
      let def = loopDefFor(id);
      let buffer = def ? await engine.loadBuffer({ name: def.id, src: def.src }) : null;
      if (!buffer && id.startsWith('project:') && g === gen.current) {
        // the composition could not be loaded: the shared project loop instead of silence (it then answers for the
        // composition on this page; the next visit tries the composition again)
        def = ORIGINAL_LOOPS.project;
        buffer = await engine.loadBuffer({ name: def.id, src: def.src });
      }
      if (g !== gen.current) {
        // a newer request or a stop arrived while this one was loading: drop it, and free a composition decoded for
        // nothing (the original loops are small and stay)
        if (def && def.id.startsWith('project:') && current.current?.def.id !== def.id && wanted.current !== def.id) engine.release(def.id);
        return;
      }
      wanted.current = null;
      if (!buffer || !def || !engine.context) return;
      const ctx = engine.context;
      // incoming while the outgoing loop is still fading: fade in over the rest of that window (the only overlap)
      const out = outgoing.current;
      const left = out ? CROSSFADE - (ctx.currentTime - out.at) : 0;
      const fadeIn = left > 0.15 ? Math.max(left, 0.6) : FADE_IN_FROM_SILENCE;
      const h = engine.startLoop(def, buffer, fadeIn, lowpassFor(pathRef.current));
      if (!h) return;
      current.current = h;
      served.current = id;
      lastTrack.current = def.id;
      setMode(def.id === 'grid' ? 'drag' : 'scroll');
    },
    [engine, retire, setMode],
  );

  // declared before the route effect, so a loop started by it already sees the new path (its contact low-pass)
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  // the page's loop: on the click (transition target) or the commit; only once the context has run, and never while a
  // video plays with sound
  useEffect(() => {
    if (transition?.to === pathname) return;
    if (clickOnly) {
      stop();
      return;
    }
    if (!everRan) return;
    const target = transition?.to || pathname;
    const under = pathname === ROUTES.contact ? (readUnder()?.path ?? lastPagePath.current) : null;
    const id = trackForPath(target, !!current.current || !!wanted.current, lastTrack.current, under);
    if (id) void request(id);
  }, [clickOnly, everRan, transition, pathname, request, stop]);

  // the last page that was not the contact modal (the page under it when it opens over a page)
  useEffect(() => {
    if (pathname !== ROUTES.contact) lastPagePath.current = pathname;
  }, [pathname]);

  // contact modal: the loop goes to 300 Hz; back to 10 kHz elsewhere
  useEffect(() => {
    const h = current.current;
    if (!h) return;
    if (pathname === ROUTES.contact) engine.rampLowpass(h, LP_CONTACT.hz, LP_CONTACT.seconds);
    else engine.rampLowpass(h, LP_OPEN.hz, LP_OPEN.seconds);
  }, [pathname, engine]);

  // back-forward cache: a restored document asks for its page's loop again (the old request is void)
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      gen.current++;
      wanted.current = null;
      if (!engine.everRan) return;
      const id = trackForPath(window.location.pathname, !!current.current, lastTrack.current, null);
      if (id) void request(id);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [engine, request]);

  // unmount (never in practice: the provider lives in the root layout): stop everything, void pending requests
  useEffect(
    () => () => {
      gen.current++;
      wanted.current = null;
      if (outgoing.current) engine.stopLoop(outgoing.current.h, CUT);
      if (current.current) engine.stopLoop(current.current, CUT);
      current.current = null;
    },
    [engine],
  );

  useInteraction(current, mode);
  return null;
}

/**
 * The original "Interaction" (module 38893 `N`): drag/wheel/touch playback-rate modulation and scroll reverb, on the
 * original loops only. The compositions play as written (a rate change would move their pitch and tempo).
 */
function useInteraction(current: MutableRefObject<LoopHandle | null>, mode: AudioInteractionMode) {
  const [dragging, setDragging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDist = useRef(1);
  const lastTouchY = useRef<number | null>(null);

  useEffect(() => {
    const bg = () => {
      const h = current.current;
      return h && !h.stopping && h.def.modulation === 'original' ? h : null;
    };
    const onDown = (e: Event) => {
      if (mode === 'scroll') return;
      if (!(e.target instanceof HTMLCanvasElement)) return;
      timer.current = setTimeout(() => {
        setDragging(true);
        const h = bg();
        if (h) gsap.to(h.source.playbackRate, { ...RATE_TWEEN, value: 1 - lastDist.current });
      }, 100);
    };
    const onUp = () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      setDragging(false);
      const h = bg();
      if (h) gsap.to(h.source.playbackRate, { value: 1, ...RATE_TWEEN });
    };
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (mode === 'scroll') return;
      const x = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const y = 'touches' in e ? e.touches[0].clientY : e.clientY;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy) / Math.sqrt(cx * cx + cy * cy);
      const h = bg();
      if (dragging && h) gsap.to(h.source.playbackRate, { ...RATE_TWEEN, value: 1 - d });
      else lastDist.current = d;
    };
    const setReverb = (v: number) => {
      const h = bg();
      if (!h) return;
      const r = Math.min(1, Math.max(0, v));
      gsap.to(h.wetGain.gain, { ...RATE_TWEEN, value: r });
      gsap.to(h.dryGain.gain, { ...RATE_TWEEN, value: 1 - r });
    };
    const onScroll = () => {
      // Original quirk kept: its scroll handler captured the initial "scroll" mode forever — the scroll reverb therefore
      // applies in drag mode too.
      if (!bg()) return;
      const de = document.documentElement;
      const p = (de.scrollTop || document.body.scrollTop) / ((de.scrollHeight || document.body.scrollHeight) - (de.clientHeight || window.innerHeight));
      if (p < 0.3) return;
      const n = (p - 0.3) / 0.7;
      if (Number.isFinite(n)) setReverb(n);
    };
    const onWheel = (e: WheelEvent) => {
      const h = bg();
      if (mode === 'drag' || !h) return;
      const n = Math.min(1, Math.max(0, Math.abs(e.deltaY) / 100));
      gsap.to(h.source.playbackRate, { ...RATE_TWEEN, value: 1 + 0.3 * n }); // never reset (original bug)
    };
    const onTouchMove = (e: TouchEvent) => {
      const h = bg();
      if (mode === 'drag' || !h) return;
      const y = e.touches[0].clientY;
      if (lastTouchY.current === null) {
        lastTouchY.current = y;
        return;
      }
      const dy = lastTouchY.current - y;
      lastTouchY.current = y;
      const n = Math.min(1, Math.max(0, Math.abs(dy) / 100));
      gsap.to(h.source.playbackRate, { ...RATE_TWEEN, value: 1 + 0.3 * n });
    };
    const opts = { passive: true } as AddEventListenerOptions;
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchstart', onDown, opts);
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchmove', onMove, opts);
    window.addEventListener('wheel', onWheel, opts);
    window.addEventListener('scroll', onScroll, opts);
    window.addEventListener('touchmove', onTouchMove, opts);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchstart', onDown);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [mode, dragging, current]);
}

export default SoundDirector;
