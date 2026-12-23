// Veil: the site's own compositions with the game's vectors (assets-src/projects/veil/vetores, copied from the game's
// repository, never edited here). Used by build-brand-assets.mjs (tasks `veil` and `atlas`).
//   hero   2400×1350  the court in a fan, one card face down in the middle (project page, Novidades, contact, Estúdio)
//   og     1200×630   sharing image: signature, phrase of the published home page and three cards
//   tile   1200×1200  work-grid thumbnail
// Rules of the game's identity ("Corte") kept here: flat inks, hard shadows with no blur, a halftone, 12° cuts, no
// gradients, the signature never distorted, crimson and gold only as fills.
import fs from 'node:fs';
import path from 'node:path';

const INK = { canvas: '#0F1015', surface: '#1B1C25', ivory: '#F5EFE0', crimson: '#E52227', gold: '#F0AC2C' };

export function veilArt(ROOT) {
  const dir = path.join(ROOT, 'assets-src/projects/veil/vetores');
  const fonts = path.join(ROOT, 'public/fonts/veil');
  const uri = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
  const svg = (name) => uri(path.join(dir, `${name}.svg`), 'image/svg+xml');

  /** one card: art + the game's frame (the back already carries its own), an ivory edge and a hard shadow */
  const card = (name, { x, y, w, r, shadow = INK.canvas, frame = INK.gold, z = 1 }) => {
    const h = (w * 4) / 3;
    const edge = Math.max(3, Math.round(w * 0.017));
    return `<div class="card" style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;z-index:${z};transform:rotate(${r}deg);box-shadow:0 0 0 ${edge}px ${INK.ivory},0 0 0 ${edge * 2}px ${INK.canvas},${edge * 4}px ${edge * 4}px 0 ${edge * 2}px ${shadow}">
      <img src="${svg(name)}">${name === 'veil-card-back' ? '' : `<i style="color:${frame}">${fs.readFileSync(path.join(dir, 'veil-card-frame.svg'), 'utf8')}</i>`}</div>`;
  };
  /** rays from (x, y), as on the game's table */
  const rays = (x, y, c = INK.surface) => `<div class="rays" style="background:repeating-conic-gradient(from 4deg at ${x}px ${y}px, ${c} 0 7deg, transparent 7deg 15deg)"></div>`;
  const halftone = (h, size, c) =>
    `<div style="position:absolute;left:0;right:0;bottom:0;height:${h}px;background:${c};-webkit-mask:url(${svg('veil-halftone')}) repeat-x left bottom/${size}px ${h}px"></div>`;
  const shards = (name, x, y, w, r = 0) => `<img src="${svg(name)}" style="position:absolute;left:${x - w / 2}px;top:${y - w / 2}px;width:${w}px;height:${w}px;transform:rotate(${r}deg)">`;

  const page = (w, h, body) => `<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:Anybody;src:url(${uri(path.join(fonts, 'anybody-latin-black-italic-variable.woff2'), 'font/woff2')}) format('woff2');font-weight:900;font-stretch:50% 150%;font-style:italic}
    html,body{margin:0}
    main{position:relative;width:${w}px;height:${h}px;overflow:hidden;background:${INK.canvas}}
    .rays{position:absolute;inset:0}
    .card{position:absolute;background:${INK.canvas}}
    .card img,.card i,.card svg{position:absolute;inset:0;width:100%;height:100%;display:block}
    h1{position:absolute;margin:0;font:italic 900 80px/0.94 Anybody;color:${INK.ivory}}
  </style><main>${body}</main>`;

  /** the fan: cards on a circle whose centre is far below the frame */
  const fan = (names, { cx, cy, radius, step, w, back }) =>
    names
      .map((name, i) => {
        const k = i - (names.length - 1) / 2;
        const a = (k * step * Math.PI) / 180;
        const closed = name === 'veil-card-back';
        return card(name, {
          // the neighbours step aside for the larger card in the middle
          x: cx + Math.sin(a) * radius + Math.sign(k) * w * (back - 1) * 0.9,
          y: cy + radius - Math.cos(a) * radius,
          w: closed ? w * back : w,
          r: k * step,
          z: 20 - Math.round(Math.abs(k) * 2),
          shadow: closed ? INK.crimson : INK.canvas,
        });
      })
      .join('');

  return {
    hero: {
      w: 2400,
      h: 1350,
      html: page(
        2400,
        1350,
        rays(1200, 700) +
          halftone(520, 520, INK.crimson) +
          shards('veil-shards', 1200, 560, 1500, 8) +
          fan(['carta-corsario', 'carta-lamina', 'carta-regente', 'veil-card-back', 'carta-diplomata', 'carta-guardia', 'carta-inquisidor'], { cx: 1200, cy: 690, radius: 2300, step: 8.4, w: 470, back: 1.16 }),
      ),
    },
    og: {
      w: 1200,
      h: 630,
      html: page(
        1200,
        630,
        rays(880, 330) +
          halftone(210, 210, INK.crimson) +
          shards('veil-shards', 880, 300, 720, 8) +
          fan(['carta-lamina', 'veil-card-back', 'carta-regente'], { cx: 890, cy: 330, radius: 800, step: 12.5, w: 226, back: 1.12 }) +
          `<img src="${svg('veil-lockup-horizontal-dark')}" style="position:absolute;left:56px;top:60px;width:300px">` +
          `<h1 style="left:58px;top:270px;width:470px;font-size:72px;font-stretch:76%">Toda verdade aqui é uma escolha.</h1>`,
      ),
    },
    tile: {
      w: 1200,
      h: 1200,
      html: page(
        1200,
        1200,
        rays(600, 600) + shards('veil-shards', 600, 560, 1180, 8) + card('veil-card-back', { x: 480, y: 620, w: 440, r: -13, z: 2 }) + card('carta-regente', { x: 690, y: 600, w: 470, r: 7, shadow: INK.crimson, z: 3 }),
      ),
    },
  };
}

/** renders one composition of veilArt() with the given Playwright browser; PNG buffer */
export async function renderVeil(browser, { w, h, html }) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode()));
    });
    return await page.screenshot({ type: 'png' });
  } finally {
    await page.close();
  }
}
