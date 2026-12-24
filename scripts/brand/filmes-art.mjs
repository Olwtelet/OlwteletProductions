// Filmes HD Online Grátis: still pictures of the site's own opening, drawn by the site's own scene
// (src/components/project/slices/filmes/scene/cena.js, copied by sync-filmes.mjs). Used by build-brand-assets.mjs: the still
// of the project page (wide and tall), the home tile, the sharing image and the three lights of the game.
// It needs a GPU: Chrome (Playwright) with the Direct3D 11 backend, as in the checks of owner-checks/.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/** the instant drawn: everything has landed and the lamps have settled */
const STILL = 22.15;
export const FILMES_STILLS = {
  wide: { w: 2400, h: 1350, format: 'larga' },
  tall: { w: 1200, h: 1500, format: 'alta', with: { livre: 0.955 } },
  tile: { w: 1000, h: 1000, format: 'alta', with: { fracL: 0.86, fracA: 0.6, livre: 0.97 } },
  og: { w: 1200, h: 630, format: 'larga', with: { fracL: 0.8, fracA: 0.56 } },
  lights: { w: 2400, h: 1350, format: 'larga', with: { fracL: 0.684 }, guns: [-1.5, 0.35, 1.35, -0.5, 0.2, 0.95] },
};

const PAGE = `<!doctype html><canvas id="c"></canvas><script src="/cena.js"></script><script>
const { criarCena, roteiro, TEMPOS, FORMATOS } = Abertura;
let gl, scene;
async function still({ w, h, format, with: over = {}, guns }, t) {
  const canvas = document.getElementById('c');
  canvas.width = w; canvas.height = h;
  gl ??= canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  const mask = await createImageBitmap(await (await fetch('/abertura-' + format + '.webp')).blob());
  const f = { ...FORMATOS[format], ...over };
  if (scene) scene.trocar(mask, f.meiaLargura); else scene = criarCena(gl, mask, f.meiaLargura);
  scene.tamanho(w, h, Math.ceil(w / 2), Math.ceil(h / 2));
  scene.corte();
  const e = roteiro(guns ? TEMPOS.fecha - 0.05 : t, -1, 0, f, scene.nome, w / h);
  if (guns) { // the same state as stage.worker.ts, apart()
    const L = f.lampada;
    Object.assign(e, { lamp: [0, 1, 2].flatMap((i) => [L[0] + guns[i * 2] * 2.2, L[1] + guns[i * 2 + 1] * 2.2, L[2]]), juntas: false, obt: [1, 1, 1],
      pot: [1, 0.85, 1.9].map((x) => f.potencia * 1.1 * x), franja: guns.map((v) => -v), pleno: [0.92, 0, 0, 0], alcance: 1e3, barras: 0, canhao: [0, 0, 0] });
  }
  for (let i = 0; i < 24; i++) scene.desenhar(e, 72, 2600); // the fog averages half of the previous frame
  return canvas.toDataURL('image/png');
}
</script>`;

/** PNG buffers of the requested stills, by name */
export async function renderFilmes(chromium, root, names = Object.keys(FILMES_STILLS)) {
  const files = { '/cena.js': 'src/components/project/slices/filmes/scene/cena.js', '/abertura-larga.webp': 'public/assets/filmes/abertura-larga.webp', '/abertura-alta.webp': 'public/assets/filmes/abertura-alta.webp' };
  const server = http.createServer((req, res) => {
    const f = files[req.url];
    if (req.url !== '/' && !f) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': f ? (f.endsWith('.js') ? 'text/javascript' : 'image/webp') : 'text/html; charset=utf-8' });
    res.end(f ? fs.readFileSync(path.join(root, f)) : PAGE);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const out = {};
    for (const n of names) out[n] = Buffer.from((await page.evaluate(([s, t]) => still(s, t), [FILMES_STILLS[n], STILL])).split(',')[1], 'base64');
    return out;
  } finally {
    await browser.close();
    server.close();
  }
}

/** the name without its accent as a plain alpha mask, for the page's own drawing when there is no WebGL2 */
export async function nameMask(sharp, file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4, 255);
  for (let i = 0; i < info.width * info.height; i++) rgba[i * 4 + 3] = data[i * info.channels];
  return sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).resize({ width: 1400 }).webp({ quality: 40, alphaQuality: 90 }).toBuffer();
}
