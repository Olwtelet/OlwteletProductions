// Playback levels of every site sound (owner's request, 2026-12-09: the music and the sound effects were too loud).
//   node scripts/audio/measure-site-levels.mjs
// Decodes each file in Chrome (what the browser plays; a mono file plays on both channels), measures it with the
// ITU-R BS.1770-4 implementation of analyze.mjs and writes src/content/sound-levels.json, which audioEngine.ts reads:
// - background loops: integrated loudness, brought to MUSIC_TARGET_LUFS, so every page's music sits at one level
//   (before, the project compositions played about 5 LU above the home and Companhia loops);
// - effects: momentary maximum (400 ms window; the clips are short), brought down to EFFECT_TARGET_LUFS;
// - score: a piece that takes the page's music's place for a few seconds (the opening of Filmes HD Online Grátis). Its files
//   are one take, so they share one gain: the loudest instant of the piece, brought down to SCORE_TARGET_LUFS.
// A sound is only ever turned down (gain <= 1): nothing gets louder than it was. Re-run after changing a sound file.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, decodeInChrome, loudness, samplePeakDb } from './analyze.mjs';

export const MUSIC_TARGET_LUFS = -20;
export const EFFECT_TARGET_LUFS = -22;
export const SCORE_TARGET_LUFS = -17;

const SOUNDS = [
  { src: '/assets/sounds/grid.mp3', kind: 'music' },
  { src: '/assets/sounds/other.mp3', kind: 'music' },
  { src: '/assets/sounds/project.mp3', kind: 'music' },
  { src: '/assets/sounds/projects/filmes-hd-online-gratis.mp3', kind: 'music' },
  { src: '/assets/sounds/projects/veil.mp3', kind: 'music' },
  { src: '/assets/sounds/projects/filmes-abertura-a.mp3', kind: 'score' },
  { src: '/assets/sounds/projects/filmes-abertura-b.mp3', kind: 'score' },
  { src: '/assets/sounds/click.mp3', kind: 'effect' },
  { src: '/assets/sounds/load.mp3', kind: 'effect' },
  { src: '/assets/sounds/riser.mp3', kind: 'effect' },
  { src: '/assets/sounds/swipe.mp3', kind: 'effect' },
  { src: '/assets/sounds/whoosh.mp3', kind: 'effect' },
];

const decoded = await decodeInChrome(SOUNDS.map((s) => path.join(ROOT, 'public', s.src)));
const levels = {};
const TARGET = { music: MUSIC_TARGET_LUFS, effect: EFFECT_TARGET_LUFS, score: SCORE_TARGET_LUFS };
for (const [i, s] of SOUNDS.entries()) {
  const d = decoded[i];
  let ch = d.chans.length === 1 ? [d.chans[0], d.chans[0]] : d.chans;
  // a clip shorter than 1 s is padded with silence, so the 400 ms window of the momentary measure exists
  if (ch[0].length < 44100) {
    ch = ch.map((c) => {
      const padded = new Float64Array(44100);
      padded.set(c);
      return padded;
    });
  }
  const L = loudness(ch, 44100);
  const measured = s.kind === 'music' ? L.integrated : L.momentaryMax;
  const gainDb = Math.min(0, TARGET[s.kind] - measured);
  levels[s.src] = {
    kind: s.kind,
    measuredLufs: Math.round(measured * 100) / 100,
    measure: s.kind === 'music' ? 'integrated' : 'momentary max',
    peakDbfs: Math.round(samplePeakDb(ch) * 100) / 100,
    gainDb: Math.round(gainDb * 100) / 100,
    gain: Math.round(10 ** (gainDb / 20) * 1000) / 1000,
  };
}
const take = Object.values(levels).filter((l) => l.kind === 'score');
const quietest = take.reduce((a, b) => (b.gainDb < a.gainDb ? b : a));
for (const l of take) Object.assign(l, { gainDb: quietest.gainDb, gain: quietest.gain });
const out = {
  $meta: {
    generator: 'scripts/audio/measure-site-levels.mjs',
    note: 'Playback gain of each site sound (src/components/providers/audioEngine.ts). Music to one integrated loudness, effects down to one momentary maximum; never above 1.',
    musicTargetLufs: MUSIC_TARGET_LUFS,
    effectTargetLufs: EFFECT_TARGET_LUFS,
    scoreTargetLufs: SCORE_TARGET_LUFS,
  },
  levels,
};
fs.writeFileSync(path.join(ROOT, 'src/content/sound-levels.json'), JSON.stringify(out, null, 2) + '\n');
for (const [src, l] of Object.entries(levels)) console.log(src.padEnd(52), `${l.measure} ${l.measuredLufs} LUFS`.padEnd(30), `gain ${l.gainDb} dB (${l.gain})`);
