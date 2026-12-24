// Web Audio engine — port of the original AudioProvider class (chunk app/layout module 68262) and the clip
// table (module 32682). See docs/recon/intro-and-chrome.md §9.
//
// Effects (playClip):  src → lowpass(10 kHz) → dry(level) → master ;  lowpass → convolver(2 s noise) → wet(0) → master
// The per-clip `gain` node (clip volume) is created but NEVER connected (original quirk). Set APPLY_CLIP_VOLUMES = true
// to apply the designers' intended volumes instead.
//
// Levels (owner's request, 2026-12-09: the music and the effects were too loud): every sound plays at its own measured
// level, src/content/sound-levels.json (written by scripts/audio/measure-site-levels.mjs from the files as Chrome
// decodes them). The music of every page sits at one integrated loudness (-20 LUFS; the project compositions used to
// play about 5 LU above the home's loop) and the effects are brought down to a momentary maximum of -22 LUFS. A sound is
// only ever turned down. An effect's level is its dry gain; a loop's level is the top of its fade envelope.
//
// Background loops (startLoop, used by SoundDirector): src → lowpass → fade → dry → loops → master ; fade → convolver →
// wet → loops. `fade` is the loop's own envelope: every start, stop and crossfade is scheduled on it with AudioParam
// automation on the audio clock (it keeps time in a hidden tab, has no zipper noise, and a fade scheduled while the
// context is suspended plays out after the resume). The envelope rises to the loop's level (see Levels above).
// `loops` is one gain for all of them: a page that plays a sound of its own (the opening and the three lights of the Filmes
// page) lowers it with duck() and gives it back with unduck(); no loop's envelope is touched.
//
// Olwtelet: ONE engine per document (`audioEngine` below), so remounts or route changes can never create a second
// AudioContext. The provider creates the context at mount; under the browsers' autoplay policy it may start
// "suspended", and unlock() resumes it from the first real user activation (any click, tap or key, see
// SoundProvider). The master gain starts at 0 and the provider fades it in.
import gsap from 'gsap';
import soundLevels from '@/content/sound-levels.json';

/** Playback gain of a sound file (0..1), from its measured loudness; 1 for a file that was never measured. */
export function levelOf(src: string): number {
  const l = (soundLevels.levels as Record<string, { gain: number } | undefined>)[src];
  return l && l.gain > 0 && l.gain <= 1 ? l.gain : 1;
}

export type ClipName = 'click' | 'grid' | 'load' | 'other' | 'project' | 'riser' | 'swipe' | 'whoosh';
export interface ClipDef {
  name: ClipName;
  src: string;
  volume: number;
  type: 'effect' | 'background';
}

/** Module 32682 (paths are site-root, served from public/assets/sounds). */
export const CLIPS: Record<ClipName, ClipDef> = {
  click: { name: 'click', src: '/assets/sounds/click.mp3', volume: 0.1, type: 'effect' },
  grid: { name: 'grid', src: '/assets/sounds/grid.mp3', volume: 0.85, type: 'background' },
  load: { name: 'load', src: '/assets/sounds/load.mp3', volume: 1, type: 'effect' },
  other: { name: 'other', src: '/assets/sounds/other.mp3', volume: 0.3, type: 'background' },
  project: { name: 'project', src: '/assets/sounds/project.mp3', volume: 0.2, type: 'background' },
  riser: { name: 'riser', src: '/assets/sounds/riser.mp3', volume: 0.1, type: 'effect' },
  swipe: { name: 'swipe', src: '/assets/sounds/swipe.mp3', volume: 0.2, type: 'effect' },
  whoosh: { name: 'whoosh', src: '/assets/sounds/whoosh.mp3', volume: 0.1, type: 'effect' },
};

/** false = original behaviour (dangling per-clip gain ⇒ unity gain). */
export const APPLY_CLIP_VOLUMES = false;

/**
 * A background loop. `loopStart`/`loopEnd` (seconds) mark one period inside the file: the composed tracks carry a
 * margin of audio before and after it, so the loop is seamless whatever delay the MP3 encoder or decoder adds.
 * `modulation`: 'original' = the drag/wheel playback-rate and scroll-reverb play of the original site (grid, other,
 * project); 'none' = the composition plays as written (a rate change would shift its pitch and tempo).
 */
export interface LoopDef {
  id: string;
  src: string;
  loopStart?: number;
  loopEnd?: number;
  modulation: 'original' | 'none';
}

export interface ClipNodes {
  source: AudioBufferSourceNode;
  gain: GainNode;
  filter: BiquadFilterNode;
  reverb: ConvolverNode;
  wetGain: GainNode;
  dryGain: GainNode;
}

/** A playing background loop (SoundDirector owns them). */
export interface LoopHandle extends ClipNodes {
  def: LoopDef;
  /** the loop's envelope (0 → 1 fade in, → 0 fade out) */
  fade: GainNode;
  /** set once a fade-out is scheduled; the source stops when it ends */
  stopping: boolean;
}

interface Source {
  name: string;
  src: string;
}

/**
 * Schedule an equal-power ramp (sin/cos quarter wave, so a crossfade keeps the sum's loudness steady) from `from` to
 * `to` as short linear segments. Not setValueCurveAtTime: it throws when another event overlaps its range, which is
 * exactly a fade-out cutting into a fade-in when the visitor switches pages quickly; linear ramps chain and cancel
 * without that restriction.
 */
function powerRamp(p: AudioParam, from: number, to: number, start: number, dur: number, segments = 12) {
  p.setValueAtTime(from, start);
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const v = to > from ? from + (to - from) * Math.sin((t * Math.PI) / 2) : to + (from - to) * Math.cos((t * Math.PI) / 2);
    p.linearRampToValueAtTime(v, start + dur * t);
  }
}

export class AudioEngine {
  context: AudioContext | null = null;
  gain: GainNode | null = null;
  /** every background loop passes here before the master (see duck) */
  private loops: GainNode | null = null;
  private ducks = new Map<string, number>();
  private decoded = new Map<string, AudioBuffer>();
  private bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private decoding = new Map<string, Promise<AudioBuffer | null>>();
  private reverbBuffer: AudioBuffer | null = null;
  /** mute state requested before the context existed (applied immediately at init) */
  desiredMuted = true;
  /** true once the context has been running at least once (never cleared: a later iOS "interrupted" keeps loops) */
  everRan = false;
  /** a resume() started from a real user activation is pending */
  private resuming = false;
  private subs = new Set<() => void>();

  /** React external-store subscription to the context state (running / everRan). */
  subscribe = (cb: () => void) => {
    this.subs.add(cb);
    return () => {
      this.subs.delete(cb);
    };
  };
  isRunning = () => this.context?.state === 'running';
  hasEverRun = () => this.everRan;
  private notify() {
    if (this.isRunning()) this.everRan = true;
    this.subs.forEach((f) => f());
  }

  /** Create the AudioContext + master gain (at provider mount; idempotent). */
  init() {
    if (this.context || typeof window === 'undefined') return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.context = new Ctx();
    this.gain = this.context.createGain();
    this.gain.gain.value = this.desiredMuted ? 0 : 1;
    this.gain.connect(this.context.destination);
    this.loops = this.context.createGain();
    this.loops.gain.value = this.loopLevel();
    this.loops.connect(this.gain);
    this.context.addEventListener('statechange', () => this.notify());
    this.notify(); // autoplay allowed: the context may already be running
  }

  /**
   * Resume a suspended / interrupted context. Call it synchronously inside a user-activation event handler (Safari
   * requires the call in the gesture's own task). Events without user activation (a touch that ended a scroll, wheel)
   * are ignored where the browser exposes navigator.userActivation, so they cannot leave a resume pending.
   */
  unlock() {
    const c = this.context;
    if (!c) return;
    const st = c.state as string;
    if (st !== 'suspended' && st !== 'interrupted') return;
    const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (ua && !ua.isActive) return;
    this.resuming = true;
    c.resume()
      .catch(() => {})
      .finally(() => {
        this.resuming = false;
        this.notify();
      });
  }

  mute(immediate = false) {
    this.desiredMuted = true;
    if (!this.gain) return;
    if (immediate) {
      gsap.killTweensOf(this.gain.gain);
      this.gain.gain.value = 0;
      return;
    }
    gsap.to(this.gain.gain, { value: 0, duration: 0.5, ease: 'sine.out' });
  }

  unmute() {
    this.desiredMuted = false;
    if (!this.gain) return;
    gsap.to(this.gain.gain, { value: 1, duration: 0.5, ease: 'sine.out' });
  }

  /** Lower the background loops to `level` while `owner` plays a sound of its own; the lowest request wins. */
  duck(owner: string, level: number, seconds: number) {
    this.ducks.set(owner, level);
    this.rampLoops(seconds);
  }

  /** Give the loops back, `delay` seconds from now. */
  unduck(owner: string, seconds: number, delay = 0) {
    if (this.ducks.delete(owner)) this.rampLoops(seconds, delay);
  }

  private loopLevel = () => Math.min(1, ...this.ducks.values());

  private rampLoops(seconds: number, delay = 0) {
    if (!this.context || !this.loops) return;
    const now = this.context.currentTime;
    const p = this.loops.gain;
    const from = p.value;
    p.cancelScheduledValues(now);
    p.setValueAtTime(from, now); // the level reached right now, before the pending ramp is cancelled
    if (delay > 0) p.setValueAtTime(from, now + delay);
    p.linearRampToValueAtTime(this.loopLevel(), now + delay + Math.max(0.02, seconds));
  }

  /** Fetch the bytes (no decoding — no AudioContext needed). */
  prefetch(def: Source): Promise<ArrayBuffer | null> {
    let p = this.bytes.get(def.name);
    if (!p) {
      p = fetch(def.src)
        .then((r) => {
          if (!r.ok) throw new Error(`Failed to load clip: ${r.statusText}`);
          return r.arrayBuffer();
        })
        .catch((e) => {
          console.warn('error loading clip', def.name, e);
          // Olwtelet: forget the failure, so the next request fetches again (a short network drop no longer silences
          // that loop for the rest of the visit)
          this.bytes.delete(def.name);
          return null;
        });
      this.bytes.set(def.name, p);
    }
    return p;
  }

  /** Fetch (if needed) and decode; the decoded buffer is kept until release(). */
  loadBuffer(def: Source): Promise<AudioBuffer | null> {
    const have = this.decoded.get(def.name);
    if (have) return Promise.resolve(have);
    let p = this.decoding.get(def.name);
    if (!p) {
      p = (async () => {
        // the whole body in the try: a failed download is forgotten too (finally), so the next request fetches again
        // instead of getting the same null for the rest of the visit (the first await always yields, so the set below
        // runs before this finally)
        try {
          const ab = await this.prefetch(def);
          if (!ab || !this.context) return null;
          // decodeAudioData detaches the buffer: decode a copy so a later retry (or a release + reload) still works
          const buffer = await this.context.decodeAudioData(ab.slice(0));
          this.decoded.set(def.name, buffer);
          return buffer;
        } catch (e) {
          console.warn('error decoding clip', def.name, e);
          return null;
        } finally {
          this.decoding.delete(def.name);
        }
      })();
      this.decoding.set(def.name, p);
    }
    return p;
  }

  /** Free a decoded buffer (a composed track takes ~30 MB decoded); the compressed bytes stay for a quick re-decode. */
  release(name: string) {
    this.decoded.delete(name);
  }

  /** Decode every already-fetched effect clip (called right after init). */
  decodeAll() {
    for (const name of this.bytes.keys()) {
      const def = (CLIPS as Record<string, ClipDef | undefined>)[name];
      if (def && def.type === 'effect') void this.loadBuffer(def);
    }
  }

  /** an effect started on a suspended context would be queued and play together with the others at unlock */
  private effectAllowed(def: ClipDef) {
    return def.type !== 'effect' || this.isRunning() || this.resuming;
  }

  private graph(ctx: AudioContext, buffer: AudioBuffer, volume: number) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1e4;
    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeReverbBuffer(2);
    const wetGain = ctx.createGain();
    const dryGain = ctx.createGain();
    wetGain.gain.value = 0;
    dryGain.gain.value = 1;
    return { source, gain, filter, reverb, wetGain, dryGain };
  }

  /** Effects (click, riser, swipe, whoosh, load): played once, original graph. */
  async playClip(def: ClipDef): Promise<ClipNodes | null> {
    if (!this.context || !this.gain) return null; // original logs an error here; no context ⇒ nothing audible anyway
    if (!this.effectAllowed(def)) return null;
    const buffer = await this.loadBuffer(def);
    if (!buffer || !this.context || !this.gain) return null;
    if (!this.effectAllowed(def)) return null;
    const nodes = this.graph(this.context, buffer, def.volume);
    nodes.dryGain.gain.value = levelOf(def.src);
    const { source, gain, filter, reverb, wetGain, dryGain } = nodes;
    source.connect(filter);
    if (APPLY_CLIP_VOLUMES) {
      filter.connect(gain);
      gain.connect(dryGain);
    } else {
      filter.connect(dryGain);
    }
    dryGain.connect(this.gain);
    filter.connect(reverb);
    reverb.connect(wetGain);
    wetGain.connect(this.gain);
    source.start();
    return nodes;
  }

  /**
   * Start a background loop silent and fade it in over `fadeIn` seconds (equal power). Composed tracks start at their
   * loop start (the margin before it is only there for the codec) and loop between loopStart and loopEnd.
   */
  startLoop(def: LoopDef, buffer: AudioBuffer, fadeIn: number, lowpassHz = 1e4): LoopHandle | null {
    const ctx = this.context;
    if (!ctx || !this.loops) return null;
    const nodes = this.graph(ctx, buffer, 1);
    const fade = ctx.createGain();
    const now = ctx.currentTime;
    fade.gain.value = 0;
    powerRamp(fade.gain, 0, levelOf(def.src), now, Math.max(0.05, fadeIn));
    nodes.filter.frequency.value = lowpassHz;
    nodes.source.loop = true;
    const hasPoints = def.loopStart !== undefined && def.loopEnd !== undefined && def.loopEnd > def.loopStart && def.loopEnd <= buffer.duration;
    if (hasPoints) {
      nodes.source.loopStart = def.loopStart!;
      nodes.source.loopEnd = def.loopEnd!;
    }
    nodes.source.connect(nodes.filter);
    nodes.filter.connect(fade);
    fade.connect(nodes.dryGain);
    nodes.dryGain.connect(this.loops);
    fade.connect(nodes.reverb);
    nodes.reverb.connect(nodes.wetGain);
    nodes.wetGain.connect(this.loops);
    nodes.source.start(now, hasPoints ? def.loopStart : 0);
    const handle: LoopHandle = { ...nodes, def, fade, stopping: false };
    nodes.source.addEventListener('ended', () => this.disconnect(handle), { once: true });
    return handle;
  }

  /** Fade a loop out over `seconds` (equal power, from its current level) and stop it at the end. */
  stopLoop(h: LoopHandle, seconds: number) {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    const p = h.fade.gain;
    // the level reached right now (also halfway through a fade-in), read before the pending ramps are cancelled
    const from = Math.max(0, Math.min(1, p.value));
    p.cancelScheduledValues(now);
    const d = Math.max(0.02, seconds);
    powerRamp(p, from, 0, now, d);
    h.stopping = true;
    try {
      h.source.stop(now + d + 0.02);
    } catch {}
  }

  private disconnect(h: LoopHandle) {
    for (const n of [h.source, h.filter, h.fade, h.dryGain, h.reverb, h.wetGain]) {
      try {
        n.disconnect();
      } catch {}
    }
  }

  /** Move a loop's low-pass to `hz` over `seconds` (the contact modal's 300 Hz, back to 10 kHz). */
  rampLowpass(h: LoopHandle, hz: number, seconds: number) {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    const f = h.filter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(Math.max(20, f.value), now);
    f.exponentialRampToValueAtTime(hz, now + Math.max(0.02, seconds));
  }

  /** One 2 s noise impulse response, shared by every graph (the original built one per clip). */
  private makeReverbBuffer(seconds: number): AudioBuffer {
    if (this.reverbBuffer) return this.reverbBuffer;
    const ctx = this.context!;
    const rate = ctx.sampleRate;
    const len = rate * seconds;
    const buf = ctx.createBuffer(2, len, rate);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    for (let i = 0; i < len; i++) {
      l[i] = (2 * Math.random() - 1) * Math.pow(1 - i / len, 2);
      r[i] = (2 * Math.random() - 1) * Math.pow(1 - i / len, 2);
    }
    this.reverbBuffer = buf;
    return buf;
  }
}

/**
 * The single engine of the document (shared by every SoundProvider render; init() is idempotent and SSR-safe). Kept on
 * globalThis so a development hot reload of this module never creates a second AudioContext.
 */
const g = globalThis as typeof globalThis & { __olwAudioEngine?: AudioEngine };
export const audioEngine: AudioEngine = g.__olwAudioEngine ?? (g.__olwAudioEngine = new AudioEngine());
