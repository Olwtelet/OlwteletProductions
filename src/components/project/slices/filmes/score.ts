// The sound of the Filmes page. Two instruments, both through the site's one engine (its master, its autoplay rules):
//
//   opening   the site's own score for the opening (tools/gerar-trilha.mjs in its repository), in the two parts it is
//             written in, placed against the same zero as the picture;
//   lights    the three lamps as three notes of the score, B, E and G♯ (red, green, blue). Each lamp is two sines: far from
//             the others they disagree and beat, and the beating slows down until it stops where the lights meet. A colour
//             that is made rings the bar of the test card it belongs to, on the note the score gives that bar.
//
// The page's background track is in another key, so it steps aside (audioEngine.duck) while either of them sounds.
import { audioEngine, levelOf } from '@/components/providers/audioEngine';
import { OPENING_END } from './scene/protocol';

const PARTS = [
  { name: 'filmes-abertura-a', src: '/assets/sounds/projects/filmes-abertura-a.mp3', at: 0 },
  { name: 'filmes-abertura-b', src: '/assets/sounds/projects/filmes-abertura-b.mp3', at: 6.8 },
] as const;
/** the encoder puts 529 samples before the sound, and the browser does not take them out */
const CODEC = 0.011;
/** the tail of the score, after the last bar has landed: it leaves while the page's track returns */
const TAIL = { from: OPENING_END + 0.6, seconds: 3 };

let take = 0;
let giveBack = 0;
const playing: Array<{ source: AudioBufferSourceNode; gain: GainNode }> = [];

export const openingScore = {
  prefetch() {
    for (const p of PARTS) void audioEngine.prefetch(p);
  },
  /** the opening is about to start: the page's track, which the click on the link already began, makes room for it */
  expect() {
    audioEngine.duck('opening', 0, 0.2);
  },
  /** `zero`: the instant (epoch, ms) of the scene's time 0. Joins in the middle when that is already past. */
  async play(zero: number) {
    const mine = ++take;
    const elapsed = () => (performance.timeOrigin + performance.now() - zero) / 1000;
    fadeOut(0.08);
    // the page's track comes back when the picture has landed, whatever becomes of the downloads or of the sound permission
    audioEngine.duck('opening', 0, 0.35);
    window.clearTimeout(giveBack);
    giveBack = window.setTimeout(() => audioEngine.unduck('opening', TAIL.seconds), Math.max(0, TAIL.from + 0.8 - elapsed()) * 1000);
    if (!audioEngine.isRunning()) return;
    const buffers = await Promise.all(PARTS.map((p) => audioEngine.loadBuffer(p)));
    const { context: ctx, gain: master } = audioEngine;
    // superseded, or so late that it would play over a picture at rest
    if (mine !== take || !ctx || !master || elapsed() > OPENING_END) return;
    if (!buffers.some(Boolean)) return openingScore.stop();
    // what is heard now left the engine a little earlier (much earlier, over Bluetooth)
    const start = ctx.currentTime - elapsed() - Math.min(0.25, ctx.outputLatency || ctx.baseLatency || 0);
    const soon = ctx.currentTime + 0.01;
    PARTS.forEach((part, i) => {
      const buffer = buffers[i];
      if (!buffer) return;
      const begin = start + part.at;
      const skip = Math.max(0, soon - begin);
      if (skip >= buffer.duration - 0.2) return;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      const level = levelOf(part.src);
      source.buffer = buffer;
      source.connect(gain).connect(master);
      const from = Math.max(begin, soon);
      gain.gain.setValueAtTime(skip ? 0 : level, from);
      if (skip) gain.gain.linearRampToValueAtTime(level, from + 0.03);
      const tail = start + TAIL.from;
      if (tail > from + 0.03) gain.gain.setValueAtTime(level, tail);
      gain.gain.linearRampToValueAtTime(0, Math.max(tail, from + 0.03) + TAIL.seconds);
      source.start(from, skip + CODEC);
      source.onended = () => gain.disconnect();
      playing.push({ source, gain });
    });
  },
  stop(seconds = 0.15) {
    take++;
    window.clearTimeout(giveBack);
    fadeOut(seconds);
    audioEngine.unduck('opening', 1.6, 0.3);
  },
};

function fadeOut(seconds: number) {
  const ctx = audioEngine.context;
  if (!ctx) return;
  for (const { source, gain } of playing.splice(0)) {
    const now = ctx.currentTime;
    const v = gain.gain.value;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(v, now);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    try {
      source.stop(now + seconds + 0.02);
    } catch {}
  }
}

/* ---------------------------------------------------------------- the bars */
/** the seven bars, white to blue: the note (B5 is the card's 1 kHz tone) and how bright the bar is on the card */
const semitone = (n: number) => 1000 * 2 ** (n / 12);
const BARS = [
  { hz: semitone(0), light: 0.75 },
  { hz: semitone(-2), light: 0.665 },
  { hz: semitone(-5), light: 0.526 },
  { hz: semitone(-7), light: 0.44 },
  { hz: semitone(-10), light: 0.31 },
  { hz: semitone(-12), light: 0.224 },
  { hz: semitone(-15), light: 0.086 },
];
/** a struck bar of glass (the score's `vidro`): four partials, the upper ones gone first, duller for a darker colour */
const GLASS = [
  [1, 1, 1],
  [2.32, 0.34, 0.45],
  [4.25, 0.17, 0.22],
  [6.63, 0.07, 0.1],
];
let ringing = 0;
/** ring bar 0–6 (white to blue) of the test card; `level` is the peak of its first partial */
export function ringBar(bar: number, level = 0.09, seconds = 0.9) {
  const { context: ctx, gain: master } = audioEngine;
  if (!ctx || !master || !audioEngine.isRunning()) return;
  const { hz, light } = BARS[bar];
  const bright = Math.sqrt(light / 0.75);
  const now = ctx.currentTime + 0.005;
  const out = ctx.createGain();
  // darker bars are also lower: a little more level keeps them as present as the white one
  out.gain.value = level * (1.5 - 0.5 * bright);
  out.connect(master);
  for (const [ratio, amount, decay] of GLASS) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.value = hz * ratio;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(ratio === 1 ? 1 : amount * bright, now + 0.004);
    env.gain.setTargetAtTime(0, now + 0.004, (seconds * decay) / 2.2);
    osc.connect(env).connect(out);
    osc.start(now);
    osc.stop(now + seconds * 3);
  }
  const owner = 'bar';
  const mine = ++ringing;
  audioEngine.duck(owner, 0.06, 0.08);
  window.setTimeout(() => {
    out.disconnect();
    if (mine === ringing) audioEngine.unduck(owner, 1.2);
  }, seconds * 1500);
}

/* ---------------------------------------------------------------- the three lamps */
const LAMPS = [
  { hz: semitone(-24), pan: -0.45 },
  { hz: semitone(-19), pan: 0.45 },
  { hz: semitone(-15), pan: 0 },
];
/** beats per second at the edge of the stage, and wall units at which they get there */
const BEATS = { most: 8, reach: 2.6 };

export class LampTones {
  private bus: GainNode | null = null;
  private lamps: Array<{ a: OscillatorNode; b: OscillatorNode; gain: GainNode }> = [];
  private held = false;
  /** lamps in hand while the browser still withholds the sound: they start when it lets go */
  private waiting: readonly number[] | null = null;
  private stopWaiting = audioEngine.subscribe(() => {
    if (this.waiting && audioEngine.isRunning()) this.hold(this.waiting);
  });

  private build(ctx: AudioContext, master: GainNode) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(master);
    this.lamps = LAMPS.map(({ hz, pan }) => {
      const gain = ctx.createGain();
      gain.gain.value = 0.3;
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      const [a, b] = [ctx.createOscillator(), ctx.createOscillator()];
      a.frequency.value = b.frequency.value = hz;
      a.connect(gain);
      b.connect(gain);
      gain.connect(side).connect(this.bus!);
      a.start();
      b.start();
      return { a, b, gain };
    });
  }
  /** a hand on a lamp: its note comes forward, the other two stay behind it */
  hold(lamps: readonly number[]) {
    const { context: ctx, gain: master } = audioEngine;
    this.waiting = lamps;
    if (!ctx || !master || !audioEngine.isRunning()) return;
    this.waiting = null;
    if (!this.bus) this.build(ctx, master);
    this.held = true;
    audioEngine.duck('lamps', 0, 0.4);
    this.lamps.forEach(({ gain }, i) => gain.gain.setTargetAtTime(lamps.includes(i) ? 0.55 : 0.16, ctx.currentTime, 0.06));
    this.bus!.gain.cancelScheduledValues(ctx.currentTime);
    this.bus!.gain.setTargetAtTime(0.07, ctx.currentTime, 0.07);
  }
  /** how far each lamp is from its nearest neighbour, in wall units */
  tune(distances: readonly number[]) {
    const ctx = audioEngine.context;
    if (!ctx || !this.held) return;
    this.lamps.forEach(({ b }, i) => b.frequency.setTargetAtTime(LAMPS[i].hz + BEATS.most * Math.min(1, distances[i] / BEATS.reach), ctx.currentTime, 0.04));
  }
  release(seconds = 0.5) {
    this.waiting = null;
    const ctx = audioEngine.context;
    if (!ctx || !this.bus || !this.held) return;
    this.held = false;
    this.bus.gain.cancelScheduledValues(ctx.currentTime);
    this.bus.gain.setTargetAtTime(0, ctx.currentTime, seconds / 3);
    audioEngine.unduck('lamps', 2, 1.2);
  }
  dispose() {
    this.release(0.1);
    this.stopWaiting();
    const { bus, lamps } = this;
    this.bus = null;
    this.lamps = [];
    window.setTimeout(() => {
      for (const { a, b } of lamps) {
        a.stop();
        b.stop();
      }
      bus?.disconnect();
    }, 300);
  }
}
