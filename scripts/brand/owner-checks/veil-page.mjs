// The Veil page (2026-12-26): the round, the table and the dealer's lights, used as a visitor would. Local server by
// default, GET only.
//   node scripts/brand/owner-checks/veil-page.mjs <outDir> [parts: doubt,table,lights,widths,text]
//   BASE=https://… for another server; the parts are independent: split them to run at the same time
//   doubt   60 rounds at 1440 px (mouse and keyboard) and 60 at 390 px (touch, reduced motion): each outcome follows the rules,
//           the deck is the table's, the closed card is not in the document, the focus goes to the next button
//   table   the 24 tables (3 × 4 occupants, with and without factions) by click, and a seat by the arrow keys: the cards, the
//           sentence of the table and the note are the ones of the choice
//   lights  the five lights by button, by key and on the picture itself, at 1440 and 390 px
//   widths  320 to 2560 px: nothing wider than the window, every control 44 px high or more, every action fits in its card,
//           and the page stays still when an answer, a round, a seat, the factions or a light change a text
//   text    150% and 200% text at 390 and 1280 px, and Windows' high contrast: nothing collides nor leaves the window, and
//           the chosen option, light and switch are told apart from the others
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3000';
const OUT = path.resolve(process.argv[2]);
fs.mkdirSync(OUT, { recursive: true });
const PARTS = (process.argv[3] || 'doubt,table,lights,widths,text').split(',');
const PAGE = '/projetos/veil';
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(ok ? 'ok  ' : 'FAIL', name, typeof detail === 'string' ? detail : JSON.stringify(detail));
};
const b = await chromium.launch({ channel: 'chrome', headless: true });
async function open(w, h, { mobile = false, calm = false } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', reducedMotion: calm ? 'reduce' : 'no-preference' });
  const p = await c.newPage();
  p.problems = [];
  p.on('console', (m) => m.type() === 'error' && p.problems.push(m.text().slice(0, 200)));
  p.on('pageerror', (e) => p.problems.push(e.message));
  p.on('response', (r) => r.status() >= 400 && p.problems.push(`${r.status()} ${r.url()}`));
  await p.goto(BASE + PAGE, { waitUntil: 'load' });
  await p.waitForTimeout(1800);
  return p;
}
const block = (p, id) => p.locator(`[data-slice-type="veil_${id}"]`);

/** the game's rules: name → [what it declares on this page, its seat] */
const COURT = {
  Regente: ['Taxas', 'regente'],
  Mecenas: ['Cooperação', 'regente'],
  Alquimista: ['Aposta', 'regente'],
  Lâmina: [null, null],
  Corsário: ['Extorquir', null],
  Guardiã: [null, null],
  Diplomata: ['Trocar', 'diplomata'],
  Inquisidor: ['Investigar', 'diplomata'],
  Arlequim: ['Desordem', 'diplomata'],
  Tribuno: ['Compartilhamento', 'diplomata'],
};
const fileOf = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const nameOf = (file) => Object.keys(COURT).find((n) => fileOf(n) === file);
const opened = (l) => l.locator('img').evaluateAll((x) => x.map((i) => i.getAttribute('src')).filter((s) => !s.includes('verso')).map((s) => s.split('/').pop().replace('.svg', '')));

async function doubt(w, h, tag, opts) {
  const p = await open(w, h, opts);
  // the block also holds, unseen, the other declarations that keep its height: only the live text counts
  const sec = block(p, 'doubt');
  const live = sec.locator('[aria-live]');
  await sec.scrollIntoViewIfNeeded();
  const count = { verdade: 0, blefe: 0, passou: 0 };
  const claims = {};
  const bad = [];
  for (let i = 0; i < 60; i++) {
    const shout = await live.locator('h3').innerText();
    const who = (await live.locator('p', { hasText: /^\s*alega/ }).innerText()).replace('alega', '').trim();
    const table = (await live.locator('p', { hasText: /^O baralho desta mesa tem/ }).innerText()).replace('O baralho desta mesa tem ', '').replace('.', '').split(/, | e /);
    claims[who] = (claims[who] ?? 0) + 1;
    if (i === 0 && (!shout.includes('Taxas') || table.join() !== 'Regente,Lâmina,Corsário,Guardiã,Diplomata')) bad.push(['first', shout, table]);
    if (!shout.includes(`declara ${COURT[who][0]}`)) bad.push(['action', who, shout]);
    if (table.length !== 5 || !table.includes(who) || ['regente', 'diplomata'].some((s) => table.filter((n) => COURT[n][1] === s).length !== 1)) bad.push(['table', table]);
    if ((await opened(sec)).length) bad.push(['the closed card is in the document']);
    const button = sec.getByRole('button', { name: i % 5 === 4 ? 'Permitir' : 'Contestar' });
    if (opts?.mobile) await button.tap();
    else if (i % 3 === 0) {
      await button.focus();
      await p.keyboard.press('Enter');
    } else await button.click();
    const said = await live.locator('h3').innerText();
    const text = await live.locator('p').innerText();
    const faces = (await opened(sec)).map(nameOf);
    const k = said.startsWith('Era verdade') ? 'verdade' : said.startsWith('Era blefe') ? 'blefe' : 'passou';
    count[k]++;
    if (k === 'verdade' && (faces.length !== 1 || faces[0] !== who || !text.includes(who))) bad.push([k, who, faces, text]);
    if (k === 'blefe' && (faces.length !== 1 || faces[0] === who || !table.includes(faces[0]) || !text.includes(faces[0]) || !text.includes(who))) bad.push([k, who, faces, text]);
    if (k === 'blefe' && (who === 'Alquimista') !== text.includes('As moedas dela são suas')) bad.push(['aposta', who, text]);
    if (k === 'passou' && faces.length) bad.push([k, faces]);
    const focus = () => p.evaluate(() => document.activeElement?.textContent);
    if ((await focus()) !== 'Outra rodada') bad.push(['focus', await focus()]);
    await sec.getByRole('button', { name: 'Outra rodada' }).click();
    if ((await focus()) !== 'Contestar') bad.push(['focus', await focus()]);
  }
  check(`doubt ${tag}`, !bad.length && !p.problems.length && count.verdade > 5 && count.blefe > 5, { count, claims, bad: bad.slice(0, 5), problems: p.problems });
  await p.context().close();
}

async function tableChecks() {
  const p = await open(1440, 900);
  const sec = block(p, 'table');
  await sec.scrollIntoViewIfNeeded();
  const seats = { regente: ['Regente', 'Mecenas', 'Alquimista'], diplomata: ['Diplomata', 'Inquisidor', 'Arlequim', 'Tribuno'] };
  // the unseen texts that hold the height of a seat have no inner text
  const cards = async () => (await sec.locator('h3').allInnerTexts()).filter(Boolean);
  const say = () => sec.locator('[role=status]').innerText();
  const bad = [];
  const notes = {};
  if ((await cards()).slice().sort().join() !== ['Mecenas', 'Lâmina', 'Corsário', 'Guardiã', 'Arlequim'].sort().join()) bad.push(['start', await cards()]);
  for (const factions of [true, false]) {
    const sw = sec.getByRole('switch');
    if ((await sw.isChecked()) !== factions) await sec.locator('label', { has: p.getByRole('switch') }).click();
    for (const a of seats.regente)
      for (const d of seats.diplomata) {
        for (const n of [a, d]) await sec.locator('label', { has: p.getByRole('radio', { name: n, exact: true }) }).click();
        const got = await cards();
        const text = await say();
        const parts = [factions && 'Facções', a !== 'Regente' && a, d !== 'Diplomata' && d].filter(Boolean);
        if (got.length !== 5 || ![a, d, 'Lâmina', 'Corsário', 'Guardiã'].every((n) => got.includes(n))) bad.push([a, d, got]);
        if (!text.startsWith(`Nesta mesa: ${parts.length ? parts.join(' · ') : 'jogo-base'}.`)) bad.push([a, d, factions, text]);
        const kind = text.includes('clássica') ? 'classic' : text.includes('ranqueado') ? 'ranked' : 'other';
        notes[kind] = [...(notes[kind] ?? []), parts.join('+') || 'base'];
      }
  }
  if (notes.classic?.join() !== 'base' || notes.ranked?.join() !== 'Facções+Inquisidor') bad.push(['notes', notes.classic, notes.ranked]);
  // the arrow keys move inside a seat, and Tab reaches the other one
  await sec.getByRole('radio', { name: 'Regente' }).click({ force: true });
  await p.keyboard.press('ArrowDown');
  if (!(await cards()).includes('Mecenas')) bad.push(['arrow', await cards()]);
  await p.keyboard.press('Tab');
  const next = await p.evaluate(() => document.activeElement?.value);
  if (next !== 'tribuno') bad.push(['tab', next]);
  check('table', !bad.length && !p.problems.length, { others: notes.other?.length, bad: bad.slice(0, 5), problems: p.problems });
  await p.context().close();
}

async function lights(w, h, tag, opts) {
  const p = await open(w, h, opts);
  const sec = block(p, 'dealer');
  const stage = sec.locator('[role=img]');
  await stage.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => [...document.querySelectorAll('[data-slice-type=veil_dealer] img')].every((i) => i.complete && i.naturalWidth), null, { timeout: 15000 });
  const bad = [];
  /** which light is on top at each fifth of the stage, from the clip paths themselves */
  const seen = () => stage.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const layers = [...el.children];
    const inside = (poly, x, y) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > y !== poly[j][1] > y && x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
      return c;
    };
    const px = (v, size) => {
      const probe = document.createElement('i');
      probe.style.cssText = `position:absolute;visibility:hidden;left:${v}`;
      el.append(probe);
      const n = parseFloat(getComputedStyle(probe).left);
      probe.remove();
      return Number.isFinite(n) ? n : size;
    };
    const polys = layers.map((l) => getComputedStyle(l).clipPath.replace(/^polygon\(|\)$/g, '').split(/,(?![^(]*\))/).map((pt, i) => [px(pt.trim().replace(/\s+\S+$/, ''), r.width), i < 2 ? 0 : r.height]));
    return [0.06, 0.34, 0.47, 0.6, 0.94].map((k) => {
      const hit = polys.map((q, i) => (inside(q, k * r.width, r.height / 2) ? i : -1)).filter((i) => i >= 0);
      return hit.length === 1 ? hit[0] : `${hit}`;
    });
  });
  if ((await seen()).join() !== '0,1,2,3,4') bad.push(['cut', await seen()]);
  await sec.screenshot({ path: path.join(OUT, `luzes-${tag}.jpg`), type: 'jpeg', quality: 80 });
  const names = ['A tarde', 'O Algoz', 'A Máscara', 'O Luto', 'A Aurora'];
  for (const [i, n] of names.entries()) {
    const button = sec.getByRole('button', { name: n });
    if (i % 2) {
      await button.focus();
      await p.keyboard.press('Space');
    } else if (opts?.mobile) await button.tap();
    else await button.click();
    await p.waitForTimeout(opts?.calm ? 60 : 650);
    if ((await seen()).join() !== Array(5).fill(i).join()) bad.push([n, await seen()]);
    if ((await button.getAttribute('aria-pressed')) !== 'true' || !(await sec.locator('[role=status]').innerText()).startsWith(n)) bad.push([n, 'text']);
    await stage.screenshot({ path: path.join(OUT, `luz-${i}-${tag}.jpg`), type: 'jpeg', quality: 80 });
  }
  await sec.getByRole('button', { name: names[4] }).click();
  await p.waitForTimeout(650);
  if ((await seen()).join() !== '0,1,2,3,4') bad.push(['cut again', await seen()]);
  // the picture itself: a strip opens, and the next click closes it
  const box = await stage.boundingBox();
  await stage.click({ position: { x: box.width * 0.47, y: box.height * 0.5 } });
  await p.waitForTimeout(650);
  if ((await seen()).join() !== '2,2,2,2,2') bad.push(['picture', await seen()]);
  await stage.click({ position: { x: box.width * 0.9, y: box.height * 0.3 } });
  await p.waitForTimeout(650);
  if ((await seen()).join() !== '0,1,2,3,4') bad.push(['picture back', await seen()]);
  check(`lights ${tag}`, !bad.length && !p.problems.length, { bad, problems: p.problems });
  await p.context().close();
}

async function widths(w) {
  const p = await open(w, w < 700 ? 740 : 900, { mobile: w < 700, calm: true });
  const bad = [];
  const r = await p.evaluate(() => {
    // not innerWidth: an emulated phone widens it to whatever overflows
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const small = [...document.querySelectorAll('[data-slice-type^=veil_] :is(button, a, label)')].map((e) => [e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44);
    const text = [...document.querySelectorAll('[data-slice-type^=veil_] :is(p, dd, dt, li, legend, figcaption, label)')].map((e) => [e.textContent.trim().slice(0, 30), parseFloat(getComputedStyle(e).fontSize)]).filter(([, s]) => s < 15);
    return { wide, small, text };
  });
  if (r.wide > 0) bad.push(['wider than the window', r.wide]);
  if (r.small.length) bad.push(['low controls', r.small]);
  if (r.text.length) bad.push(['small text', r.text]);
  // every name and text of the table inside its column, whatever the choice
  const table = block(p, 'table');
  for (const n of ['Mecenas', 'Alquimista', 'Regente', 'Inquisidor', 'Tribuno', 'Diplomata', 'Arlequim']) {
    await table.locator('label', { has: p.getByRole('radio', { name: n, exact: true }) }).click();
    // the text itself, not the plate behind it: the slanted plates lean out of their box on purpose
    const over = await table.evaluate((el) =>
      [...el.querySelectorAll('h3, dd, dt, label, li')]
        .filter((e) => {
          const range = document.createRange();
          range.selectNodeContents(e);
          const box = e.getBoundingClientRect();
          return [...range.getClientRects()].some((x) => x.right > box.right + 1 || x.left < box.left - 1);
        })
        .map((e) => e.textContent),
    );
    if (over.length) bad.push([n, over]);
    const out = await table.evaluate((el) => [...el.querySelectorAll('fieldset label')].filter((e) => e.getBoundingClientRect().right > e.closest('fieldset').getBoundingClientRect().right + 1).map((e) => e.textContent));
    if (out.length) bad.push([n, 'plates wider than their column', out]);
  }
  // the page keeps its height when a seat, the factions or the light change
  const height = () => p.evaluate(() => document.documentElement.scrollHeight);
  const h0 = await height();
  for (const n of ['Regente', 'Mecenas', 'Alquimista', 'Diplomata', 'Inquisidor', 'Arlequim', 'Tribuno']) {
    await table.locator('label', { has: p.getByRole('radio', { name: n, exact: true }) }).click();
    if (Math.abs((await height()) - h0) > 2) bad.push([n, 'moves the page', (await height()) - h0]);
  }
  await table.locator('label', { has: p.getByRole('switch') }).click();
  if (Math.abs((await height()) - h0) > 2) bad.push(['factions move the page', (await height()) - h0]);
  const h1 = await height();
  for (const n of ['A tarde', 'O Algoz', 'A Máscara', 'O Luto', 'A Aurora']) {
    await block(p, 'dealer').getByRole('button', { name: n }).click();
    if (Math.abs((await height()) - h1) > 2) bad.push([n, 'moves the page', (await height()) - h1]);
  }
  // the longest action of the round fits in its card
  const sec = block(p, 'doubt');
  const seen = new Set();
  const h2 = await height();
  const still = async (when) => {
    const d = (await height()) - h2;
    if (Math.abs(d) > 2) bad.push([when, 'moves the page', d]);
  };
  for (let i = 0; i < 70 && seen.size < 8; i++) {
    const shout = await sec.locator('[aria-live] h3').innerText();
    if (!seen.has(shout)) {
      seen.add(shout);
      const over = await sec.locator('[aria-live] h3').evaluate((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const card = e.closest('[aria-live]').getBoundingClientRect();
        return Math.round(range.getBoundingClientRect().right - card.right);
      });
      if (over > 0) bad.push([shout, over]);
    }
    await sec.getByRole('button', { name: i % 2 ? 'Permitir' : 'Contestar' }).click();
    await still('an answer');
    await sec.getByRole('button', { name: 'Outra rodada' }).click();
    await still('a new round');
  }
  check(`width ${w}`, !bad.length && !p.problems.length && seen.size === 8, { bad, actions: seen.size, problems: p.problems });
  await p.context().close();
}

async function text(w, size) {
  const p = await open(w, w < 700 ? 800 : 900, { calm: true });
  await p.addStyleTag({ content: `html { font-size: ${size}px !important }` });
  await p.waitForTimeout(400);
  const bad = await p.evaluate(() => {
    const out = [];
    const page = document.documentElement;
    if (page.scrollWidth > page.clientWidth) out.push(['wider than the window', page.scrollWidth - page.clientWidth]);
    const table = document.querySelector('[data-slice-type=veil_table]');
    const seen = [...table.querySelectorAll('h3, dt, dd, label, li, [role=status]')].filter((e) => getComputedStyle(e).visibility === 'visible' && e.textContent.trim());
    const boxes = seen.map((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return [e.textContent.slice(0, 20), [...range.getClientRects()].filter((r) => r.width > 2)];
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        if (boxes[i][1].some((a) => boxes[j][1].some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6))) out.push([boxes[i][0], 'over', boxes[j][0]]);
    return out;
  });
  await block(p, 'table').screenshot({ path: path.join(OUT, `texto-${w}-${size}.jpg`), type: 'jpeg', quality: 75 });
  check(`text ${w} px at ${size / 0.16}%`, !bad.length, bad.slice(0, 8));
  await p.context().close();
}
async function contrast() {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR', forcedColors: 'active', reducedMotion: 'reduce' });
  const p = await c.newPage();
  await p.goto(BASE + PAGE, { waitUntil: 'load' });
  await p.waitForTimeout(1500);
  await block(p, 'dealer').getByRole('button', { name: 'O Algoz' }).click();
  const look = () => p.evaluate(() => {
    const plate = (e) => getComputedStyle(e, '::before').backgroundColor;
    const by = (id, sel) => [...document.querySelectorAll(`[data-slice-type=veil_${id}] ${sel}`)];
    const track = by('table', '[role=switch] + span')[0];
    return { options: by('table', 'fieldset label').map((e) => [e.querySelector('input').checked, plate(e)]), lights: by('dealer', 'button').map((e) => [e.getAttribute('aria-pressed') === 'true', plate(e)]), track: getComputedStyle(track).backgroundColor };
  });
  const on = await look();
  await block(p, 'table').screenshot({ path: path.join(OUT, 'contraste.jpg'), type: 'jpeg', quality: 80 });
  await block(p, 'table').locator('label', { has: p.getByRole('switch') }).click();
  const off = await look();
  const apart = (list) => {
    const chosen = new Set(list.filter(([x]) => x).map(([, c1]) => c1));
    return chosen.size === 1 && list.every(([x, c1]) => x || !chosen.has(c1));
  };
  check('high contrast', apart(on.options) && apart(on.lights) && on.track !== off.track, { on, off: off.track });
  await c.close();
}

const jobs = [];
if (PARTS.includes('text')) jobs.push(text(390, 24), text(390, 32), text(1280, 24), text(1280, 32), contrast());
if (PARTS.includes('doubt')) jobs.push(doubt(1440, 900, 'mouse and keys'), doubt(390, 844, 'touch', { mobile: true, calm: true }));
if (PARTS.includes('table')) jobs.push(tableChecks());
if (PARTS.includes('lights')) jobs.push(lights(1440, 900, '1440'), lights(390, 844, '390', { mobile: true }));
if (PARTS.includes('widths')) jobs.push(...[320, 360, 390, 768, 1024, 1440, 1920, 2560].map(widths));
await Promise.all(jobs);
await b.close();
console.log(failures ? `${failures} failure(s)` : 'all passed');
process.exit(failures ? 1 : 0);
