// What the site actually sends to the speakers, measured in the browser (GET only), on any base URL (2026-12-09):
//   node scripts/brand/owner-checks/audio-levels.mjs <baseUrl> <outDir>
// An init script taps the connection to the AudioContext's destination (the master output) with an AnalyserNode;
// nothing in the page changes. The audio is released by a real key press (Tab), as a visitor would.
// - music: on Companhia (Estúdio), Filmes HD Online Grátis and Veil, RMS level of the output over 8 s, once the loop
//   has faded in (unweighted dBFS; for comparing builds, not a loudness standard);
// - effects: the loudest 50 ms window of the output in the 2.5 s after a click that plays the transition sounds
//   (Estúdio → Filmes: click + riser; Filmes → home: click + swipe), with the music under them.
// Writes audio-levels.json.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const BASE = process.argv[2].replace(/\/$/, '');
const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });

const TAP = () => {
  window.__level = { blocks: [] };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode && !window.__level.an) {
      const an = this.context.createAnalyser();
      an.fftSize = 2048;
      connect.call(this, an);
      window.__level.an = an;
      const buf = new Float32Array(an.fftSize);
      // one block of 2048 samples (about 46 ms) every 46 ms: mean square and peak, with a timestamp
      setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let ms = 0;
        let pk = 0;
        for (const v of buf) {
          ms += v * v;
          pk = Math.max(pk, Math.abs(v));
        }
        window.__level.blocks.push([Math.round(performance.now()), ms / buf.length, pk]);
      }, 46);
    }
    return r;
  };
};
const db = (x) => (x > 0 ? Math.round(10 * Math.log10(x) * 10) / 10 : -Infinity);
/** RMS (dBFS) of the blocks between two times, and the loudest 50 ms block and the sample peak */
const window_ = (blocks, t0, t1) => {
  const b = blocks.filter((x) => x[0] >= t0 && x[0] <= t1);
  if (!b.length) return null;
  const mean = b.reduce((s, x) => s + x[1], 0) / b.length;
  return { blocks: b.length, rmsDbfs: db(mean), loudest50msDbfs: db(Math.max(...b.map((x) => x[1]))), peakDbfs: Math.round(20 * Math.log10(Math.max(...b.map((x) => x[2]), 1e-9)) * 10) / 10 };
};

const out = { base: BASE, music: {}, transitions: {} };
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
await ctx.addInitScript(TAP);
const p = await ctx.newPage();
const now = () => p.evaluate(() => Math.round(performance.now()));
const blocks = () => p.evaluate(() => window.__level.blocks);

for (const [name, route] of [
  ['companhia', '/companhia/estudio'],
  ['filmes', '/projetos/filmes-hd-online-gratis'],
  ['veil', '/projetos/veil'],
]) {
  await p.goto(BASE + route, { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(2500);
  await p.keyboard.press('Tab');
  await p.waitForTimeout(6000);
  const t0 = await now();
  await p.waitForTimeout(8000);
  out.music[name] = window_(await blocks(), t0, await now());
  console.log('music', name, JSON.stringify(out.music[name]));
}

// transitions, with the music playing under them
await p.goto(BASE + '/companhia/estudio', { waitUntil: 'load', timeout: 90000 });
await p.waitForTimeout(2500);
await p.keyboard.press('Tab');
await p.waitForTimeout(6000);
let t = await now();
await p.locator('a[href="/projetos/filmes-hd-online-gratis"]').first().click();
await p.waitForTimeout(2500);
out.transitions['estudio→filmes (click + riser)'] = window_(await blocks(), t, await now());
await p.waitForTimeout(6000);
t = await now();
await p.locator('header a[href="/"]').first().click();
await p.waitForTimeout(2500);
out.transitions['filmes→home (click + swipe)'] = window_(await blocks(), t, await now());
for (const [k, v] of Object.entries(out.transitions)) console.log('transition', k, JSON.stringify(v));
fs.writeFileSync(path.join(OUT, 'audio-levels.json'), JSON.stringify(out, null, 1));
await b.close();
