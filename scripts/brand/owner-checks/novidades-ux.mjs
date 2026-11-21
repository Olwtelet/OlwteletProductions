// Novidades and the new header with mouse, keyboard and touch, and with reduced motion (GET only), on any base URL
// (2026-11-21):   node scripts/brand/owner-checks/novidades-ux.mjs <baseUrl> <outDir>
// - header: at 1440 × 900 and 390 × 844, every element of the header that occupies space or can take focus; only the
//   brand mark's link and the Novidades button may be there (and the decorative blur layer, which takes no pointer);
// - keyboard: Tab from the top of /novidades, recording each focused element and whether its focus is visible
//   (outline or ring); Enter on the first contents entry opens its post; on the post, Tab reaches "Voltar para Novidades";
// - mouse: the Novidades button on another page opens /novidades with the page transition;
// - touch: at 390 × 844, a tap on a contents entry opens the post, a tap on "Voltar para Novidades" returns;
// - reduced motion: with prefers-reduced-motion, no animation runs in the page's opening and no image is clipped;
// - the bottom navigation's labels never overlap (320, 390, 768, 1440 px).
// Writes novidades-ux.json.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const BASE = process.argv[2].replace(/\/$/, '');
const OUT = path.resolve(process.argv[3]);
fs.mkdirSync(OUT, { recursive: true });
const out = { base: BASE, cases: {} };
const save = () => fs.writeFileSync(path.join(OUT, 'novidades-ux.json'), JSON.stringify(out, null, 1));
const result = (name, ok, detail) => {
  out.cases[name] = { ok, ...detail };
  save();
  console.log(ok ? 'ok ' : 'NOT', name, JSON.stringify(detail).slice(0, 300));
};
const b = await chromium.launch({ channel: 'chrome', headless: true });
const open = async (w, h, mobile = false, extra = {}) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', ...extra });
  return { ctx, p: await ctx.newPage() };
};

// header contents
for (const [view, w, h, mobile] of [
  ['desktop', 1440, 900, false],
  ['mobile', 390, 844, true],
]) {
  const { ctx, p } = await open(w, h, mobile);
  await p.goto(BASE + '/companhia/estudio', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  const items = await p.evaluate(() => {
    const header = document.querySelector('header');
    if (!header) return null;
    return [...header.querySelectorAll('*')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const focusable = el.matches('a[href], button, [tabindex]:not([tabindex="-1"])');
        return (focusable || (r.width > 0 && r.height > 0 && el.children.length === 0)) && cs.visibility !== 'hidden';
      })
      .map((el) => ({ tag: el.tagName.toLowerCase(), cls: String(el.className.baseVal ?? el.className).split(' ')[0].replace(/^[A-Za-z0-9]+_/, '').slice(0, 30), text: (el.textContent || '').trim().slice(0, 30), href: el.getAttribute('href'), pointer: getComputedStyle(el).pointerEvents }));
  });
  const links = items.filter((i) => i.tag === 'a').map((i) => i.href);
  const others = items.filter((i) => i.tag !== 'a' && !/GradientBlurBg|HomeMark|path|svg|g$/.test(i.cls) && !['path', 'svg', 'g', 'circle', 'rect', 'polygon'].includes(i.tag));
  result(`header-${view}`, JSON.stringify(links) === JSON.stringify(['/', '/novidades']) && others.length === 0, { links, others, count: items.length });
  await ctx.close();
}

// keyboard
{
  const { ctx, p } = await open(1440, 900);
  await p.goto(BASE + '/novidades', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  const stops = [];
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press('Tab');
    stops.push(
      await p.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
        return { tag: el.tagName.toLowerCase(), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40), href: el.getAttribute('href'), visible };
      }),
    );
  }
  const entry = stops.find((s) => s.href && s.href.startsWith('/novidades/'));
  let opened = null;
  if (entry) {
    // focus that entry again and press Enter
    await p.goto(BASE + '/novidades', { waitUntil: 'networkidle' });
    await p.waitForTimeout(2000);
    for (let i = 0; i < 12; i++) {
      await p.keyboard.press('Tab');
      if ((await p.evaluate(() => document.activeElement.getAttribute('href'))) === entry.href) break;
    }
    await p.keyboard.press('Enter');
    await p.waitForTimeout(3000);
    opened = await p.evaluate(() => location.pathname);
  }
  let back = false;
  for (let i = 0; i < 6 && !back; i++) {
    await p.keyboard.press('Tab');
    back = (await p.evaluate(() => document.activeElement.textContent?.trim())) === 'Voltar para Novidades';
  }
  const invisible = stops.filter((s) => !s.visible);
  result('keyboard', !!entry && opened === entry.href && back && invisible.length === 0, { stops, opened, backReached: back, invisible });
  await ctx.close();
}

// mouse: the header button
{
  const { ctx, p } = await open(1440, 900);
  await p.goto(BASE + '/companhia/processo', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  await p.locator('header a[href="/novidades"]').click();
  await p.waitForTimeout(3000);
  const url = await p.evaluate(() => location.pathname);
  const current = await p.locator('header a[href="/novidades"]').getAttribute('aria-current');
  result('mouse-header-button', url === '/novidades' && current === 'page', { url, ariaCurrent: current });
  await ctx.close();
}

// touch
{
  const { ctx, p } = await open(390, 844, true);
  await p.goto(BASE + '/novidades', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  const target = await p.locator('nav[aria-labelledby="indice"] a').first().getAttribute('href');
  await p.locator('nav[aria-labelledby="indice"] a').first().tap();
  await p.waitForTimeout(3000);
  const onPost = await p.evaluate(() => location.pathname);
  await p.locator('a', { hasText: 'Voltar para Novidades' }).first().tap();
  await p.waitForTimeout(3000);
  const backTo = await p.evaluate(() => location.pathname);
  result('touch', onPost === target && backTo === '/novidades', { target, onPost, backTo });
  await ctx.close();
}

// reduced motion
{
  const { ctx, p } = await open(1440, 900, false, { reducedMotion: 'reduce' });
  for (const route of ['/novidades', '/novidades/filmes-hd-online-gratis-no-ar']) {
    await p.goto(BASE + route, { waitUntil: 'networkidle' });
    await p.waitForTimeout(800);
    const r = await p.evaluate(() => {
      const root = document.querySelector('[data-reveal]');
      const running = document.getAnimations().filter((a) => root && root.contains(a.effect?.target) && a.playState === 'running').length;
      const clipped = [...document.querySelectorAll('[data-view] > div')].filter((d) => getComputedStyle(d).clipPath !== 'none').length;
      const hidden = [...root.querySelectorAll('*')].filter((el) => getComputedStyle(el).opacity === '0').length;
      return { running, clipped, hidden };
    });
    result(`reduced-motion ${route}`, r.running === 0 && r.clipped === 0 && r.hidden === 0, r);
  }
  await ctx.close();
}

// bottom navigation labels
for (const w of [320, 390, 768, 1440]) {
  const { ctx, p } = await open(w, 800, w < 768);
  // 'load', not 'networkidle': Estúdio keeps fetching its image sequence at desktop widths
  await p.goto(BASE + '/companhia/estudio', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(3500);
  const gaps = await p.evaluate(() => {
    const as = [...document.querySelectorAll('nav ul li a')];
    const rects = as.map((a) => {
      const r = document.createRange();
      r.selectNodeContents(a);
      return r.getBoundingClientRect();
    });
    const g = [];
    for (let i = 1; i < rects.length; i++) g.push(Math.round(rects[i].left - rects[i - 1].right));
    const ul = document.querySelector('nav ul').getBoundingClientRect();
    return { gaps: g, left: Math.round(ul.left), right: Math.round(window.innerWidth - ul.right) };
  });
  result(`nav-${w}`, gaps.gaps.every((g) => g >= 8) && gaps.left >= 0 && gaps.right >= 0, gaps);
  await ctx.close();
}

await b.close();
const bad = Object.entries(out.cases).filter(([, c]) => !c.ok).map(([k]) => k);
console.log(bad.length ? `NOT OK: ${bad.join(', ')}` : 'all cases ok');
