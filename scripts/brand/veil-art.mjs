// Veil: the site's own compositions with the game's vectors (assets-src/projects/veil/vetores, copied from the game's
// repository, never edited here). Used by build-brand-assets.mjs (tasks `veil`, `veil-launch` and `atlas`).
//   cover  2400×1350  the opening of the game's home page: the court leaning over whoever arrives, and its headline
//                     (project page, Novidades, contact, Estúdio)
//   og     1200×630   sharing image: the same scene and headline, with the signature
//   tile   1200×1200  work-grid thumbnail: the raised hand that swears, a crown from afar, with a card behind it
//   launch 2400×1350  the cover of the launch (2026-12-23): the first six cards in a fan. Only the launch post shows it
// Rules of the game's identity ("Corte") kept here: flat inks, hard shadows with no blur, a halftone, 12° cuts, no
// gradients, the signature never distorted, crimson and gold only as fills.
import fs from 'node:fs';
import path from 'node:path';

const INK = { canvas: '#0F1015', surface: '#1B1C25', ivory: '#F5EFE0', crimson: '#E52227', gold: '#F0AC2C' };

/** The scenes of the game's home page (vetores/pagina-principal): each file and the box it takes in its scene, in the
 *  scene's own units (x, y, width, height), as the game's own tables give them; back to front. */
const COURT = [
  ['abertura-luz', -1500, 0, 3000, 500],
  ['vazio', -10, 0, 640, 380],
  ['capuz-manto', -640, -60, 660, 330],
  ['diplomata', 230, -10, 1270, 580],
  ['corsario', -1500, -10, 1270, 580],
  ['quem-fala', -1500, 360, 3000, 340],
  ['capuz-frente', -450, -10, 540, 410],
];
const HAND = [
  ['veludo', -40, -240, 1000, 1200],
  ['carta-atras-da-mao', -40, -10, 1040, 970],
  ['mao-erguida', -40, -10, 1040, 970],
];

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

  /** a scene of the home page, `u` pixels a unit, with its zero at (x, y) */
  const scene = (layers, u, x, y) =>
    layers.map(([name, lx, ly, lw, lh]) => `<img src="${svg(`pagina-principal/${name}`)}" style="position:absolute;left:${x + lx * u}px;top:${y + ly * u}px;width:${lw * u}px;height:${lh * u}px">`).join('');
  /** the headline of the game's home page, the middle words hollow as there; renderVeil() opens its width axis to `width` */
  const headline = (x, y, size, width) =>
    `<h1 data-width="${width}" style="left:${x}px;top:${y}px;font-size:${size}px;white-space:nowrap;text-transform:uppercase;letter-spacing:0.004em">A verdade <span style="color:transparent;letter-spacing:0.012em;-webkit-text-stroke:${Math.max(2, size * 0.022).toFixed(1)}px ${INK.ivory};paint-order:stroke">custa uma</span> carta.</h1>`;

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
    cover: { w: 2400, h: 1350, html: page(2400, 1350, scene(COURT, 2.02, 1212, -14) + headline(76, 1076, 214, 2240)) },
    launch: {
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
        scene(COURT, 0.98, 604, -16) + `<img src="${svg('veil-lockup-horizontal-dark')}" style="position:absolute;left:52px;top:458px;width:134px">` + headline(50, 512, 105, 1096),
      ),
    },
    tile: { w: 1200, h: 1200, html: page(1200, 1200, scene(HAND, 1.42, -168, -6)) },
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
      for (const h of document.querySelectorAll('h1[data-width]')) {
        await document.fonts.load(`italic 900 ${getComputedStyle(h).fontSize} Anybody`);
        let [low, high] = [50, 150];
        for (let i = 0; i < 12; i++) {
          const mid = (low + high) / 2;
          h.style.fontStretch = `${mid}%`;
          if (h.getBoundingClientRect().width > Number(h.dataset.width)) high = mid;
          else low = mid;
        }
        h.style.fontStretch = `${low}%`;
      }
    });
    return await page.screenshot({ type: 'png' });
  } finally {
    await page.close();
  }
}
