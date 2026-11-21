'use client';
// Sound system: original AudioProvider (module 68262). docs/recon/intro-and-chrome.md §9.
//
//   const { playClip, unlock } = useSound();   // anywhere under the provider
//   useAudioRunning();                          // true while the AudioContext is actually running
//
// Olwtelet (owner's request, 2026-11-21): the site's audio is always enabled, on every page. There is no sound control
// any more (the header lost it) and no saved preference: a choice of "off" saved by an earlier version
// ('olwtelet:sound') is erased at the first load, so no visitor stays silent because of it.
//   running   AudioContext.state === 'running'. The browser may keep it suspended until the first user activation;
//             any click, tap (pointerup / touchend) or key unlocks it (capture listeners below). Only real user
//             activation is used, as the browsers require: no flag, permission or workaround.
//   master    1 while !clickOnly and the tab is visible, else 0 (0.5 s fade; immediate on hide).
//   loops     SoundDirector (mounted here, once): the page's background loop, per-project compositions, crossfades.
//             Effects are dropped while the context is suspended (nothing bursts out at unlock).
// One AudioContext per document: `audioEngine` is a module singleton and init() is idempotent.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { clearLegacySoundPref } from '@/lib/soundPref';
import { audioEngine, CLIPS, type ClipName, type ClipNodes } from './audioEngine';
import { loopDefFor, SoundDirector, trackForPath, type AudioInteractionMode } from './SoundDirector';

export type { AudioInteractionMode };

export interface SoundContextValue {
  /** resume a suspended AudioContext (call inside a user-activation handler) */
  unlock: () => void;
  /** play an effect clip once; resolves with the node graph (null when no AudioContext yet) */
  playClip: (name: ClipName) => Promise<ClipNodes | null>;
  /** original `clickOnly`: true (e.g. a case-study video playing with sound) stops the loop and mutes the master */
  setClickOnly: (v: boolean) => void;
  clickOnly: boolean;
  audioInteractionMode: AudioInteractionMode;
  setAudioInteractionMode: (m: AudioInteractionMode) => void;
}

const SoundContext = createContext<SoundContextValue | null>(null);

/** true while the AudioContext is running (React external store: re-renders only its readers) */
export function useAudioRunning(): boolean {
  return useSyncExternalStore(audioEngine.subscribe, audioEngine.isRunning, () => false);
}

/** true once the AudioContext has run at least once in this document */
export function useAudioEverRan(): boolean {
  return useSyncExternalStore(audioEngine.subscribe, audioEngine.hasEverRun, () => false);
}

export function SoundProvider({ children }: { children: ReactNode }) {
  const engine = audioEngine;
  const [hidden, setHidden] = useState(false);
  const [clickOnly, setClickOnly] = useState(false);
  const [clipsReady, setClipsReady] = useState(false);
  // kept: the original's bubble-phase window click sets this state (render order of the first click, REPORT.md A2)
  const [, setUserClicked] = useState(false);
  const [audioInteractionMode, setAudioInteractionMode] = useState<AudioInteractionMode>('drag');
  const everRan = useAudioEverRan();

  // master gain: (hidden || clickOnly) ? mute : unmute — once clips are "ready"
  useEffect(() => {
    if (!clipsReady) return;
    if (hidden || clickOnly) engine.mute();
    else engine.unmute();
  }, [hidden, clickOnly, clipsReady, engine]);

  // mount: AudioContext (as the original, created here so its cost lands in page load, not inside the first
  // navigation click: audit 2026-11-06), the effects, unlock listeners and visibility.
  useEffect(() => {
    clearLegacySoundPref();
    setHidden(document.visibilityState === 'hidden');
    for (const c of Object.values(CLIPS)) if (c.type === 'effect') void engine.prefetch(c);
    try {
      engine.init();
      engine.decodeAll();
    } catch (e) {
      console.warn('AudioContext unavailable at mount', e);
    }
    setClipsReady(true); // original: Promise.all over undefined ⇒ resolves immediately
    // the current page's loop: bytes only, a little later, so it can start right after the unlock
    const prefetchLoop = window.setTimeout(() => {
      const id = trackForPath(window.location.pathname, false, 'grid', null);
      const def = id ? loopDefFor(id) : null;
      if (def) void engine.prefetch({ name: def.id, src: def.src });
    }, 4000);
    // Unlock on the first user activation anywhere: capture phase, before the page's own handlers (the home grid's
    // canvas calls preventDefault on touchend, which suppresses the click that the original relied on). Only events
    // that carry user activation: pointerup / touchend / click / keydown (not Escape). Not pointerdown: with a mouse
    // the activation the browser grants comes with the release. No setState here (the click-task render order stays).
    const onActivation = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') return;
      if (!engine.context) {
        engine.init();
        engine.decodeAll();
      }
      engine.unlock();
    };
    const ACTIVATION = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    for (const t of ACTIVATION) window.addEventListener(t, onActivation, opts);
    // original: window click (BUBBLE phase) → setUserClicked
    const onClick = () => {
      if (engine.context) setUserClicked(true);
    };
    // muted at once when the tab is hidden; the master effect fades it back in when it is visible again
    const onVisibility = () => {
      const h = document.visibilityState === 'hidden';
      if (h) engine.mute(true);
      setHidden(h);
    };
    window.addEventListener('click', onClick);
    window.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(prefetchLoop);
      for (const t of ACTIVATION) window.removeEventListener(t, onActivation, opts);
      window.removeEventListener('click', onClick);
      window.removeEventListener('visibilitychange', onVisibility);
    };
  }, [engine]);

  // No store mirror: the original's AudioProvider (module 68262) keeps this state in the sound context only and never
  // imports the app store; a mirror would notify every store subscriber on each change (the store notifies as zustand).

  const playClip = useCallback((name: ClipName) => engine.playClip(CLIPS[name]), [engine]);
  const unlock = useCallback(() => engine.unlock(), [engine]);

  const value = useMemo<SoundContextValue>(
    () => ({ unlock, playClip, setClickOnly, clickOnly, audioInteractionMode, setAudioInteractionMode }),
    [unlock, playClip, clickOnly, audioInteractionMode],
  );

  return (
    <SoundContext.Provider value={value}>
      <SoundDirector clickOnly={clickOnly} everRan={everRan} mode={audioInteractionMode} setMode={setAudioInteractionMode} />
      {children}
    </SoundContext.Provider>
  );
}

export function useSound(): SoundContextValue {
  const ctx = useContext(SoundContext);
  if (!ctx) throw new Error('useSound must be used inside <SoundProvider>');
  return ctx;
}

/** Same as useSound but returns null outside the provider (for components that may render in isolation). */
export function useOptionalSound(): SoundContextValue | null {
  return useContext(SoundContext);
}

export default SoundProvider;
