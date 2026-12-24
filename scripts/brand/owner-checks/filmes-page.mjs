// The Filmes HD Online Grátis page (2026-12-23): the opening, the three lights, the test card and the channels, used as a
// visitor would. Local server by default, GET only.
//   node scripts/brand/owner-checks/filmes-page.mjs <outDir> [parts: lights,hands,card,channels,opening,arrival,fallback]
//   BASE=https://… for another server; the parts run one after the other, so split them to run at the same time
//   lights    the three lamps joined by mouse, by touch and from the keyboard, starting from each pair, at 1440 and 390 px
//   hands     what hands really do: a flick, two quick clicks, a second finger, a phone turned with a pair made, the mouse
//             released outside, a swipe over the joined lamps, the lamp under the keyboard's focus absorbed by another
//   card      every session of the programme opened at 390, 900, 1024, 1440 and 1920 px: the text fits in its bar
//   channels  the five channels by click and by arrow keys; the picture shown is the one selected
//   opening   it starts by itself, can be held, dragged and resumed, and rests; the main thread keeps its frames
//   arrival   a link from a scrolled page opens the project at its top, Back returns to the place, no worker is left behind
//   fallback  without a GPU and with reduced motion
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = path.resolve(process.argv[2]);
fs.mkdirSync(OUT, { recursive: true });
const PARTS = (process.argv[3] || 'lights,hands,card,channels,opening,arrival,fallback').split(',');
const PAGE = '/projetos/filmes-hd-online-gratis';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { base: BASE };
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(ok ? 'ok  ' : 'FAIL', name, detail);
};
const GPU = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'];
const launch = (args = GPU) => chromium.launch({ channel: 'chrome', headless: true, args });
async function open(b, w, h, { mobile = false, calm = false, at = PAGE } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', reducedMotion: calm ? 'reduce' : 'no-preference' });
  const p = await c.newPage();
  p.problems = [];
  // the browser's note about unused preloads is not a problem of the page
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/preloaded using|scroll-behavior/.test(m.text()) && p.problems.push(m.text().slice(0, 200)));
  p.on('pageerror', (e) => p.problems.push(e.message));
  p.on('response', (r) => r.status() >= 400 && p.problems.push(`${r.status()} ${r.url()}`));
  await p.goto(BASE + at, { waitUntil: 'load' });
  return p;
}
/** scrolls until the element stays where it was asked to be */
async function center(p, sel, at = 0.5) {
  await p.waitForSelector(sel);
  await wait(1000);
  for (let i = 0; i < 25; i++) {
    const off = await p.evaluate(([s, k]) => {
      const r = document.querySelector(s).getBoundingClientRect();
      const d = r.top - Math.max(0, innerHeight - r.height) * k;
      window.scrollTo({ top: scrollY + d, behavior: 'instant' });
      return Math.abs(d);
    }, [sel, at]);
    if (off < 3) return;
    await wait(110);
  }
}
const LIGHTS = '[data-slice-type=filmes_converge]';
const CARD = '[data-slice-type=filmes_chart]';

if (PARTS.includes('lights')) {
  const b = await launch();
  const NAME = { '0,1': 'amarelo', '1,2': 'ciano', '0,2': 'magenta' };
  for (const [how, w, h, mobile] of [['mouse', 1440, 900, false], ['touch', 390, 844, true], ['keyboard', 1440, 900, false]]) {
    const p = await open(b, w, h, { mobile });
    await center(p, `${LIGHTS} [data-phase]`);
    await p.waitForFunction((s) => document.querySelector(`${s} [data-scene]`), LIGHTS, { timeout: 8000 }).catch(() => {});
    const cdp = await p.context().newCDPSession(p);
    const at = (i) => p.evaluate((n) => { const r = document.querySelector(`[data-lamp="${n}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, i);
    const text = () => p.evaluate((s) => document.querySelector(`${s} p[aria-live]`).textContent, LIGHTS);
    const phase = () => p.evaluate((s) => document.querySelector(`${s} [data-phase]`).dataset.phase, LIGHTS);
    const join = async (i, j) => {
      if (how === 'keyboard') {
        await p.evaluate((n) => document.querySelector(`[data-lamp="${n}"]`).focus({ preventScroll: true }), i);
        // walk to the other lamp with the arrows
        for (let k = 0; k < 90; k++) {
          const [a, c] = [await at(i), await at(j)];
          const d = [c[0] - a[0], c[1] - a[1]];
          if (Math.hypot(...d) < 3) break;
          const grouped = await p.evaluate((n) => document.querySelector(`[data-lamp="${n}"]`).dataset.sum, i);
          await p.keyboard.press(Math.abs(d[0]) > Math.abs(d[1]) ? (d[0] > 0 ? 'ArrowRight' : 'ArrowLeft') : d[1] > 0 ? 'ArrowDown' : 'ArrowUp');
          await wait(45);
          if (grouped !== (await p.evaluate((n) => document.querySelector(`[data-lamp="${n}"]`).dataset.sum, i)) || (await phase()) !== 'apart') break;
        }
        return;
      }
      const [a, c] = [await at(i), await at(j)];
      const step = (k) => [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k];
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
      if (how === 'touch') await touch('touchStart', [a]);
      else { await p.mouse.move(...a); await p.mouse.down(); }
      for (let k = 1; k <= 18; k++) {
        if (how === 'touch') await touch('touchMove', [step(k / 18)]);
        else await p.mouse.move(...step(k / 18));
        await wait(12);
      }
      await wait(60);
      if (how === 'touch') await touch('touchEnd', []);
      else await p.mouse.up();
    };
    const y0 = await p.evaluate(() => scrollY);
    for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
      await join(i, j);
      await wait(350);
      const pair = await text();
      const want = NAME[[i, j].sort().join()];
      await join(i, k);
      await p.waitForFunction((s) => document.querySelector(`${s} [data-phase]`).dataset.phase === 'rest', LIGHTS, { timeout: 7000 }).catch(() => {});
      const end = await phase();
      const said = await text();
      check(`lights ${how} ${want}`, pair.includes(want) && end === 'rest', `| ${pair} | ${end} | ${said}`);
      if (how !== 'keyboard' && i === 2) await p.screenshot({ path: path.join(OUT, `luzes-${w}.jpg`), type: 'jpeg', quality: 85 });
      if (how === 'keyboard') check('  focus after the end', (await p.evaluate(() => document.activeElement.textContent)) === 'Separar as luzes');
      await p.locator(`${LIGHTS} button`, { hasText: 'Separar as luzes' }).click();
      await center(p, `${LIGHTS} [data-phase]`);
    }
    check(`lights ${how} all seven colours`, (await p.evaluate((s) => document.querySelectorAll(`${s} li[data-made]`).length, LIGHTS)) === 7);
    check(`lights ${how} page did not scroll`, Math.abs((await p.evaluate(() => scrollY)) - y0) < 40);
    check(`lights ${how} console`, !p.problems.length, p.problems.join(' | '));
    await p.context().close();
  }
  await b.close();
}

if (PARTS.includes('hands')) {
  const b = await launch();
  const at = (p, i) => p.evaluate((n) => { const r = document.querySelector(`[data-lamp="${n}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, i);
  const state = (p) => p.evaluate((s) => ({ phase: document.querySelector(`${s} [data-phase]`).dataset.phase, sums: [0, 1, 2].map((i) => Number(document.querySelector(`[data-lamp="${i}"]`).dataset.sum)), focus: document.activeElement?.dataset?.lamp ?? null, hidden: document.activeElement?.getAttribute('aria-hidden') }), LIGHTS);
  const fresh = async (w, h, mobile) => { const p = await open(b, w, h, { mobile }); await center(p, `${LIGHTS} [data-phase]`); await p.waitForFunction((s) => document.querySelector(`${s} [data-scene]`), LIGHTS, { timeout: 8000 }).catch(() => {}); return p; };
  let p = await fresh(1440, 900);
  let [r, g, u] = [await at(p, 0), await at(p, 1), await at(p, 2)];
  await p.mouse.move(...r); await p.mouse.down(); await p.mouse.move((r[0] + g[0]) / 2, (r[1] + g[1]) / 2); await p.mouse.move(...g); await p.mouse.up(); await wait(700);
  check('hands flick joins', (await state(p)).sums[0] === 3, JSON.stringify(await state(p)));
  await p.context().close();
  p = await fresh(1440, 900);
  [r, g, u] = [await at(p, 0), await at(p, 1), await at(p, 2)];
  await p.mouse.click(...r); await wait(60); await p.mouse.click(...g); await wait(1600);
  check('hands two quick clicks end joined', ['joined', 'rest'].includes((await state(p)).phase) || new Set((await state(p)).sums).size > 1, JSON.stringify(await state(p)));
  await p.context().close();
  p = await fresh(1440, 900);
  r = await at(p, 0);
  await p.mouse.move(...r); await p.mouse.down(); await p.mouse.move(r[0] - 30, r[1] + 20); await wait(150);
  await p.evaluate((s) => document.querySelector(`${s} [data-phase]`).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', pointerId: 1, buttons: 0, clientX: 300, clientY: 300 })), LIGHTS);
  await p.mouse.up(); await wait(400);
  const [x1] = await at(p, 0);
  await p.mouse.move(r[0] + 200, r[1]); await wait(250);
  check('hands a lost release lets go', Math.abs((await at(p, 0))[0] - x1) < 3);
  await p.evaluate(() => document.querySelector('[data-lamp="2"]').focus({ preventScroll: true }));
  await p.keyboard.press('Enter'); await wait(1100);
  const f = await state(p);
  check('hands focus stays on a visible lamp', f.focus !== null && f.hidden === null, JSON.stringify(f));
  await p.context().close();
  p = await fresh(390, 844, true);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  [r, g] = [await at(p, 0), await at(p, 1)];
  await touch('touchStart', [[...r, 1]]); await touch('touchStart', [[...r, 1], [...g, 2]]);
  for (let k = 1; k <= 4; k++) { await touch('touchMove', [[...r, 1], [g[0], g[1] - k * 10, 2]]); await wait(30); }
  const [x2] = await at(p, 0);
  for (let k = 1; k <= 5; k++) { await touch('touchMove', [[r[0], r[1] + k * 8, 1], [g[0], g[1] - 40, 2]]); await wait(30); }
  await wait(150);
  const moved = (await at(p, 0))[1] - r[1];
  await touch('touchEnd', []);
  check('hands a second finger does not take the lamp', Math.abs(x2 - r[0]) < 4 && moved > 20, `x ${Math.round(x2 - r[0])}, then the first finger still moves it ${Math.round(moved)} px`);
  await p.context().close();
  p = await fresh(844, 390, true);
  const cdp2 = await p.context().newCDPSession(p);
  const t2 = (type, pts) => cdp2.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  r = await at(p, 0);
  await t2('touchStart', [r]); for (let k = 1; k <= 8; k++) { await t2('touchMove', [[r[0] - k * 25, r[1]]]); await wait(16); } await t2('touchEnd', []); await wait(300);
  await p.setViewportSize({ width: 390, height: 844 }); await wait(1500);
  const box = await p.evaluate((s) => { const q = document.querySelector(`${s} [data-phase]`).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }, LIGHTS);
  const all = [await at(p, 0), await at(p, 1), await at(p, 2)];
  check('hands a turned phone keeps every lamp on the stage', all.every(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]), JSON.stringify(all.map((q) => q.map(Math.round))));
  await center(p, `${LIGHTS} [data-phase]`);
  for (let i = 0; i < 2; i++) { await p.evaluate(() => document.querySelector('[data-lamp="0"]').focus({ preventScroll: true })); await p.keyboard.press('Enter'); await wait(1300); }
  await p.waitForFunction((s) => document.querySelector(`${s} [data-phase]`).dataset.phase === 'rest', LIGHTS, { timeout: 6000 }).catch(() => {});
  const c0 = await at(p, 0);
  const y0 = await p.evaluate(() => scrollY);
  await t2('touchStart', [c0]); for (let k = 1; k <= 12; k++) { await t2('touchMove', [[c0[0], c0[1] - k * 14]]); await wait(16); } await t2('touchEnd', []); await wait(500);
  check('hands a swipe over the joined lamps scrolls the page', (await p.evaluate(() => scrollY)) - y0 > 60, `${Math.round((await p.evaluate(() => scrollY)) - y0)} px`);
  await b.close();
}

if (PARTS.includes('card')) {
  const b = await launch();
  for (const w of [390, 900, 1024, 1440, 1920]) {
    const p = await open(b, w, 900, { calm: true });
    await center(p, `${CARD} ol`, 0.3);
    // over a slow network the first click could come before React has the page
    await p.waitForFunction((q) => Object.keys(document.querySelector(`${q} [data-bar] button`)).some((k) => k.startsWith('__react')), CARD);
    const seen = new Set();
    const bad = [];
    for (let page = 0; page < 6; page++) {
      for (let i = 0; i < 7; i++) {
        await p.locator(`${CARD} [data-bar="${i}"] button`).click();
        await wait(30);
        const r = await p.evaluate((s) => {
          const li = document.querySelector(`${s} li[data-open]`);
          const box = li.getBoundingClientRect();
          const strip = innerWidth >= 900 ? box.height * 0.075 : 0;
          return { title: li.querySelector('h3').textContent, room: Math.round(box.bottom - strip - li.querySelector('a').getBoundingClientRect().bottom), wide: li.scrollWidth - li.clientWidth };
        }, CARD);
        seen.add(r.title);
        if (r.room < 4 || r.wide > 1) bad.push(r);
      }
      const back = p.locator(`${CARD} button`, { hasText: 'Anteriores' });
      if (await back.isDisabled()) break;
      await back.click();
      await wait(50);
    }
    const sideways = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`card ${w}`, seen.size === 32 && !bad.length && sideways <= 0, `| ${seen.size} sessions, sideways ${sideways} ${JSON.stringify(bad.slice(0, 3))}`);
    await p.context().close();
  }
  await b.close();
}

if (PARTS.includes('channels')) {
  const b = await launch();
  for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const p = await open(b, w, h, { mobile });
    const S = '[data-slice-type=filmes_channels]';
    await center(p, `${S} [role=tabpanel]`);
    const now = () => p.evaluate((s) => {
      const tab = document.querySelector(`${s} [role=tab][aria-selected=true]`);
      const shown = [...document.querySelectorAll(`${s} [role=tabpanel] [data-shown] img`)];
      return { tab: tab.textContent, src: shown.length === 1 ? shown[0].currentSrc.replace(/.*canal-(\d)(-celular)?.*/, '$1$2') : shown.length, loaded: shown[0]?.naturalWidth > 0 };
    }, S);
    const got = [];
    for (let i = 0; i < 5; i++) {
      await p.locator(`${S} [role=tab]`).nth(i).click();
      await wait(700);
      got.push(await now());
    }
    await p.keyboard.press('ArrowDown');
    await wait(700);
    got.push(await now());
    const want = ['1', '2', '3', '4', '5', '1'].map((n) => n + (mobile ? '-celular' : ''));
    check(`channels ${w}`, got.every((g, i) => g.src === want[i] && g.loaded && g.tab.startsWith(want[i][0])), got.map((g) => g.src).join(' '));
    await p.context().close();
  }
  await b.close();
}

if (PARTS.includes('opening')) {
  const b = await launch();
  const p = await open(b, 1440, 900);
  const deck = () => p.evaluate(() => { const r = document.querySelector('input[type=range]'); return { t: Number(r.value), says: r.getAttribute('aria-valuetext'), key: r.previousElementSibling.textContent }; });
  // a busy GPU delays the first frame; past 3.5 s the page keeps the still picture instead
  await p.waitForFunction(() => Number(document.querySelector('input[type=range]')?.value) > 0.6, null, { timeout: 7000 }).catch(() => {});
  const a = await deck();
  check('opening starts by itself', a.t > 0.3 && a.key === 'Pausar', JSON.stringify(a));
  const frames = await p.evaluate(() => new Promise((r) => { const d = []; let l = 0; requestAnimationFrame(function f(t) { if (l) d.push(t - l); l = t; if (d.length < 240) requestAnimationFrame(f); else r(d.sort((x, y) => x - y)); }); }));
  out.frames = { median: frames[120], p95: frames[228], max: frames[239] };
  check('opening main thread', frames[228] < 25, JSON.stringify(out.frames));
  await p.locator('button', { hasText: 'Pausar' }).click();
  const c = await deck();
  await wait(500);
  check('opening holds', (await deck()).t === c.t && c.key !== 'Pausar', JSON.stringify(c));
  await p.locator('input[type=range]').fill('5.4');
  const d = await deck();
  check('opening goes to an instant', d.t === 5.4 && /sem o acento/.test(d.says), JSON.stringify(d));
  await p.locator('button', { hasText: 'Continuar' }).click();
  await wait(3700);
  const e = await deck();
  check('opening rests', e.key === 'Rever com som' && e.t === 8.6, JSON.stringify(e));
  await p.screenshot({ path: path.join(OUT, 'abertura-1440.jpg'), type: 'jpeg', quality: 85 });
  check('opening console', !p.problems.length, p.problems.join(' | '));
  await b.close();
}

if (PARTS.includes('arrival')) {
  const b = await launch();
  const p = await open(b, 1440, 900, { at: '/companhia/estudio' });
  const y = () => p.evaluate(() => Math.round(scrollY));
  await wait(1800);
  // where the page is when the link is clicked (Playwright may scroll a little to reach it)
  await p.evaluate(() => document.addEventListener('click', () => (window.__from = Math.round(scrollY)), true));
  for (const uid of ['filmes-hd-online-gratis', 'veil']) {
    await center(p, `a[href="/projetos/${uid}"]`);
    await p.locator(`a[href="/projetos/${uid}"]`).first().click();
    await p.waitForURL(`**/${uid}`);
    await wait(2200);
    const from = await p.evaluate(() => window.__from);
    const top = await y();
    const workers = p.workers().length;
    await p.evaluate(() => window.scrollTo({ top: 2100, behavior: 'instant' }));
    await wait(400);
    await p.goBack();
    await p.waitForURL('**/companhia/estudio');
    await wait(1900);
    check(`arrival ${uid}`, from > 300 && top === 0 && Math.abs((await y()) - from) < 3 && p.workers().length === 0, `| from ${from}, opens at ${top}, back at ${await y()}, workers ${workers} then ${p.workers().length}`);
    await p.goForward();
    await p.waitForURL(`**/${uid}`);
    await wait(1900);
    check(`arrival ${uid} forward`, Math.abs((await y()) - 2100) < 3, `at ${await y()}`);
    await p.goBack();
    await p.waitForURL('**/companhia/estudio');
    await wait(1900);
    check(`arrival ${uid} back again`, Math.abs((await y()) - from) < 3, `at ${await y()}`);
    // Back while the transition is still leaving the screen
    await p.locator(`a[href="/projetos/${uid}"]`).first().click();
    await p.waitForURL(`**/${uid}`);
    await wait(350);
    await p.goBack();
    await wait(2600);
    check(`arrival ${uid} early Back stays back`, p.url().endsWith('/companhia/estudio'), p.url());
  }
  // the contact modal over a page the visitor came back to
  await p.evaluate(() => window.scrollTo({ top: 2600, behavior: 'instant' }));
  await wait(500);
  await p.evaluate(() => document.querySelector('nav a[href="/contato"]').click());
  await p.waitForURL('**/contato');
  await wait(1200);
  await p.keyboard.press('Escape');
  await wait(2200);
  check('arrival contact closes where it opened', Math.abs((await y()) - 2600) < 3, `at ${await y()}`);
  await b.close();
}

if (PARTS.includes('fallback')) {
  for (const [name, args, calm] of [['no GPU', ['--disable-gpu', '--disable-software-rasterizer'], false], ['reduced motion', GPU, true]]) {
    const b = await launch(args);
    const p = await open(b, 1440, 900, { calm });
    await wait(4200);
    const hero = await p.evaluate(() => { const r = document.querySelector('input[type=range]'); return { still: getComputedStyle(document.querySelector('picture img')).opacity, t: r ? Number(r.value) : null }; });
    check(`${name}: hero`, calm ? hero.t === 8.6 : hero.still === '1' && hero.t === null, JSON.stringify(hero));
    await center(p, `${LIGHTS} [data-phase]`);
    await wait(900);
    for (let i = 0; i < 2; i++) {
      await p.evaluate(() => document.querySelector('[data-lamp="0"]').focus({ preventScroll: true }));
      await p.keyboard.press('Enter');
      await wait(1300);
    }
    await wait(calm ? 300 : 3300);
    const phase = await p.evaluate((s) => document.querySelector(`${s} [data-phase]`).dataset.phase, LIGHTS);
    check(`${name}: lights`, phase === 'rest', phase);
    await p.screenshot({ path: path.join(OUT, `reserva-${calm ? 'movimento-reduzido' : 'sem-placa'}.jpg`), type: 'jpeg', quality: 80 });
    check(`${name}: console`, !p.problems.length, p.problems.join(' | '));
    await b.close();
  }
}
console.log(failures ? `${failures} failure(s)` : 'all ok');
process.exit(failures ? 1 : 0);
