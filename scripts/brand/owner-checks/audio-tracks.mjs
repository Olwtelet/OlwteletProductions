// The site's background music, observed in the browser (GET only), on any base URL (2026-11-21):
//   node scripts/brand/owner-checks/audio-tracks.mjs <baseUrl> <outDir>
// An init script records every AudioBufferSourceNode start, stop and end (with the decoded file's duration, which
// identifies the track) and every low-pass ramp to 300 Hz / 10 kHz (the contact modal). Nothing is changed in the page.
// Cases, in Chrome with its normal autoplay policy (the audio is released by a real click or tap, never by a flag):
//   pref      an "off" saved by an earlier version ('olwtelet:sound') is erased, and the music starts at the first click
//   project   Estúdio → Filmes HD Online Grátis (the row's link): the project's own composition replaces Companhia's loop
//   rapid     four project switches 250 ms apart: in the end exactly one loop, the last page's
//   contact   the contact modal over a project lowers the loop to 300 Hz and starts nothing new; closing reopens it
//   news      a Novidades post plays its project's composition, the index plays Companhia's loop; Back/Forward follow
//   slow      a throttled network (150 KB/s, no cache): a composition still downloading when the visitor moves on never
//             starts afterwards; the new page's track starts when it arrives
//   phone     390 × 844 with touch: a tap releases the audio and the project's track plays
// Every case also checks that at most two loops ever sound together (the crossfade) and that overlaps stay short.
// Writes audio-tracks.json.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const BASE = process.argv[2].replace(/\/$/, '');
const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });
const out = { base: BASE, tracks: {}, cases: {} };
const save = () => fs.writeFileSync(path.join(OUT, 'audio-tracks.json'), JSON.stringify(out, null, 1));
const FILES = {
  grid: '/assets/sounds/grid.mp3',
  other: '/assets/sounds/other.mp3',
  project: '/assets/sounds/project.mp3',
  filmes: '/assets/sounds/projects/filmes-hd-online-gratis.mp3',
  veil: '/assets/sounds/projects/veil.mp3',
};
const FILMES = '/projetos/filmes-hd-online-gratis';
const VEIL = '/projetos/veil';

const INSTRUMENT = () => {
  window.__aud = { events: [], seq: 0 };
  const now = () => Math.round(performance.now());
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    this.__id = ++window.__aud.seq;
    const dur = this.buffer ? Math.round(this.buffer.duration * 100) / 100 : null;
    window.__aud.events.push({ t: now(), ev: 'start', id: this.__id, dur, loop: this.loop, loopStart: this.loopStart, loopEnd: this.loopEnd, offset: a[1] ?? 0, path: location.pathname });
    this.addEventListener('ended', () => window.__aud.events.push({ t: now(), ev: 'ended', id: this.__id, dur }));
    return start.apply(this, a);
  };
  const exp = AudioParam.prototype.exponentialRampToValueAtTime;
  AudioParam.prototype.exponentialRampToValueAtTime = function (v, t) {
    if (v === 300 || v === 10000) window.__aud.events.push({ t: now(), ev: 'lowpass', v });
    return exp.call(this, v, t);
  };
};

const b = await chromium.launch({ channel: 'chrome', headless: true });

// durations of the decoded files: they tell the tracks apart
{
  const p = await b.newPage();
  await p.goto(BASE + '/politica-de-privacidade', { waitUntil: 'domcontentloaded' });
  out.tracks = await p.evaluate(async (files) => {
    const r = {};
    for (const [k, src] of Object.entries(files)) {
      const ab = await (await fetch(src)).arrayBuffer();
      const buf = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(ab);
      r[k] = Math.round(buf.duration * 100) / 100;
    }
    return r;
  }, FILES);
  await p.close();
}
const nameOf = (dur) => Object.entries(out.tracks).find(([, d]) => Math.abs(d - dur) < 0.05)?.[0] ?? `?${dur}`;
const loops = (events) => events.filter((e) => e.ev === 'start' && e.loop).map((e) => ({ ...e, track: nameOf(e.dur), end: events.find((x) => x.ev === 'ended' && x.id === e.id)?.t ?? null }));
/** a source cut short by a third request fades in CUT (80 ms, a de-click ramp): overlaps up to this are not counted */
const CUT_MS = 120;
/**
 * One step of a case: what started and the low-pass ramps in this step (`events` since its mark), and, over the whole
 * page session (`all`), the loops still sounding at the end, the most loops sounding together for longer than CUT_MS
 * and the longest overlap (the crossfade).
 */
function summarize(events, all = events) {
  const step = loops(events);
  const ls = loops(all);
  const active = ls.filter((l) => l.end === null).map((l) => l.track);
  let maxTogether = 0;
  let longestOverlapMs = 0;
  for (const l of ls) {
    const lasting = ls.filter((m) => m.t <= l.t && (m === l || m.end === null || m.end - l.t > CUT_MS));
    maxTogether = Math.max(maxTogether, lasting.length);
    for (const m of ls) if (m !== l && m.t < l.t && (m.end === null || m.end > l.t)) longestOverlapMs = Math.max(longestOverlapMs, (m.end ?? Infinity) - l.t);
  }
  return { started: step.map((l) => `${l.track}@${l.path}`), active, maxTogether, longestOverlapMs, lowpass: events.filter((e) => e.ev === 'lowpass').map((e) => e.v) };
}
const mark = (p) => p.evaluate(() => window.__aud.events.length);
const since = (p, n) => p.evaluate((n) => window.__aud.events.slice(n), n);
const allEvents = (p) => p.evaluate(() => window.__aud.events);
/** crossfade 1.2 s, plus the time an ended event takes to arrive */
const OVERLAP_MAX_MS = 1600;
const push = (p, url) => p.evaluate((u) => window.next.router.push(u), url);
const caseOk = (name, ok, detail) => {
  out.cases[name] = { ok, ...detail };
  save();
  console.log(ok ? 'ok ' : 'NOT', name, JSON.stringify(detail).slice(0, 400));
};

async function newPage(opts = {}) {
  const ctx = await b.newContext({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: opts.mobile ? 2 : 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, locale: 'pt-BR' });
  await ctx.addInitScript(INSTRUMENT);
  const p = await ctx.newPage();
  return { ctx, p };
}
/** a real click (or tap) on the page's main heading: user activation, nothing navigates */
async function activate(p, mobile = false) {
  const h = p.locator('h1, h2').first();
  if (mobile) await h.tap();
  else await h.click();
}

// ---- desktop: pref, project, rapid, contact, news
{
  const { ctx, p } = await newPage();
  await p.goto(BASE + '/companhia/estudio', { waitUntil: 'networkidle' });
  await p.evaluate(() => localStorage.setItem('olwtelet:sound', 'off'));
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForTimeout(3000);
  const prefAfterLoad = await p.evaluate(() => localStorage.getItem('olwtelet:sound'));
  let n = await mark(p);
  await activate(p);
  await p.waitForTimeout(4000);
  let s = summarize(await since(p, n), await allEvents(p));
  caseOk('pref', prefAfterLoad === null && s.active.length === 1 && s.active[0] === 'other' && s.maxTogether <= 2 && s.longestOverlapMs <= OVERLAP_MAX_MS, { prefAfterLoad, ...s });

  n = await mark(p);
  await p.locator(`a[href="${FILMES}"]`).first().click();
  await p.waitForTimeout(6000);
  s = summarize(await since(p, n), await allEvents(p));
  caseOk('project', s.active.length === 1 && s.active[0] === 'filmes' && s.maxTogether <= 2 && s.longestOverlapMs <= OVERLAP_MAX_MS, { url: await p.evaluate(() => location.pathname), ...s });

  n = await mark(p);
  for (const u of [VEIL, FILMES, VEIL, FILMES]) {
    await push(p, u);
    await p.waitForTimeout(250);
  }
  await p.waitForTimeout(6000);
  s = summarize(await since(p, n), await allEvents(p));
  caseOk('rapid', s.active.length === 1 && s.active[0] === 'filmes' && s.maxTogether <= 2 && s.longestOverlapMs <= OVERLAP_MAX_MS, { url: await p.evaluate(() => location.pathname), ...s });

  n = await mark(p);
  await p.locator('nav a', { hasText: 'Contato' }).first().click();
  await p.waitForTimeout(2500);
  const open = summarize(await since(p, n), await allEvents(p));
  const n2 = await mark(p);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(3000);
  const closed = summarize(await since(p, n2), await allEvents(p));
  caseOk('contact', open.started.length === 0 && open.lowpass.includes(300) && closed.lowpass.includes(10000) && closed.started.length === 0 && closed.active.length === 1 && closed.active[0] === 'filmes', { open, closed });

  n = await mark(p);
  await push(p, '/novidades/veil-em-desenvolvimento');
  await p.waitForTimeout(5000);
  const post = summarize(await since(p, n), await allEvents(p));
  let m = await mark(p);
  await push(p, '/novidades');
  await p.waitForTimeout(5000);
  const index = summarize(await since(p, m), await allEvents(p));
  m = await mark(p);
  await p.goBack();
  await p.waitForTimeout(5000);
  const back = summarize(await since(p, m), await allEvents(p));
  m = await mark(p);
  await p.goForward();
  await p.waitForTimeout(5000);
  const forward = summarize(await since(p, m), await allEvents(p));
  caseOk('news', post.active[0] === 'veil' && index.active[0] === 'other' && back.active[0] === 'veil' && forward.active[0] === 'other' && [post, index, back, forward].every((x) => x.active.length === 1 && x.maxTogether <= 2 && x.longestOverlapMs <= OVERLAP_MAX_MS), { post, index, back, forward });
  await ctx.close();
}

// ---- slow network
{
  const { ctx, p } = await newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await p.goto(BASE + '/companhia/estudio', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 150 * 1024, uploadThroughput: 150 * 1024 });
  await activate(p);
  await p.waitForTimeout(6000);
  const n = await mark(p);
  await p.locator(`a[href="${FILMES}"]`).first().click();
  await p.waitForTimeout(2500);
  const requestedVeilAt = await p.evaluate(() => Math.round(performance.now()));
  await push(p, VEIL);
  await p.waitForTimeout(40000);
  const ev = await since(p, n);
  const s = summarize(ev, await allEvents(p));
  const lateFilmes = loops(ev).filter((l) => l.track === 'filmes' && l.t > requestedVeilAt);
  caseOk('slow', lateFilmes.length === 0 && s.active.length === 1 && s.active[0] === 'veil' && s.maxTogether <= 2 && s.longestOverlapMs <= OVERLAP_MAX_MS, { url: await p.evaluate(() => location.pathname), lateFilmes: lateFilmes.length, ...s });
  await ctx.close();
}

// ---- phone: tap
{
  const { ctx, p } = await newPage({ mobile: true });
  await p.goto(BASE + VEIL, { waitUntil: 'networkidle' });
  await p.waitForTimeout(3000);
  const n = await mark(p);
  await activate(p, true);
  await p.waitForTimeout(6000);
  const s = summarize(await since(p, n), await allEvents(p));
  caseOk('phone', s.active.length === 1 && s.active[0] === 'veil' && s.maxTogether <= 2 && s.longestOverlapMs <= OVERLAP_MAX_MS, s);
  await ctx.close();
}

await b.close();
const bad = Object.entries(out.cases).filter(([, c]) => !c.ok).map(([k]) => k);
console.log(bad.length ? `NOT OK: ${bad.join(', ')}` : 'all audio cases ok');
