// The sharing image of the site (public/brand/og-olwtelet.jpg), in two steps:
//   node --no-warnings scripts/brand/og-art.mjs [--draft]    renders the building with Blender (og-monument.py) into
//                                                            assets-src/brand/og-monument.png; about two minutes on a GPU
//   node --no-warnings scripts/brand/build-brand-assets.mjs og   finishes it and sets the words (finishMonument, below)
// The second step does not need Blender. BLENDER=<path of the executable> if it is not where Windows installs it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const MONUMENT = 'assets-src/brand/og-monument.png';

/** Corners of the mark's faces (src/content/brand-mark.ts traces them with hundreds of points), by the part they build. */
const FACES = {
  slab: [[275.8, 978.3], [307.1, 69.6], [143.8, 0], [0, 872.1]],
  blade: [[680.7, 658.4], [422.8, 581], [329.8, 193.5]],
  end: [[651.8, 918], [781.3, 846.3], [781.8, 699], [652.3, 769.6]],
  front: [[647.8, 919], [636.4, 798.1], [292, 668], [289.6, 725.6], [319.8, 735.5], [344.2, 757.1], [365.1, 781.7], [355.9, 800]],
  roof: [[778.8, 695.5], [424.3, 583.8], [651.6, 767]],
  block: [[279.3, 976.1], [375.8, 882.1], [375.8, 817], [285, 862.5]],
  step0: [[288.8, 748.2], [319.8, 735.5], [316.7, 748], [288.8, 760]],
  step1: [[287.8, 782.2], [344.2, 757.1], [337.3, 771.7], [287.8, 795.1]],
  step2: [[287.3, 818.7], [365.1, 781.7], [355.9, 800], [286.7, 833]],
  line: [[305.8, 231.6], [305.8, 243.8], [334.7, 297.5], [340.9, 294.2], [416.8, 709.3], [409.3, 706.4]],
};

/** Halation where the light is strong, and a fine even grain, so the dark gradients survive the recompression of the
 *  chat apps without bands. Returns an RGB PNG of w × h. */
export async function finishMonument(sharp, file, w, h) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [W, H] = [info.width, info.height];
  const hot = await sharp(file).removeAlpha().linear(1.7, -150).toBuffer();
  const halo = async (sigma) => sharp(await sharp(hot).resize(Math.round(W / 4)).blur(sigma).toBuffer()).resize(W, H).removeAlpha().raw().toBuffer();
  const [near, far] = [await halo(W / 360), await halo(W / 88)];
  let seed = 7;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const grain = (random() + random() - 1) * 2.2 * (W / w);
    for (let c = i * 3; c < i * 3 + 3; c++) {
      const light = Math.min(1, ((near[c] * 0.55 + far[c] * 0.75) / 255) * 0.3);
      out[c] = Math.max(0, Math.min(255, (1 - (1 - data[c] / 255) * (1 - light)) * 255 + grain));
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const base = 'C:/Program Files/Blender Foundation';
  const installed = fs.existsSync(base) ? fs.readdirSync(base).sort().reverse().map((d) => path.join(base, d, 'blender.exe')).find((f) => fs.existsSync(f)) : null;
  const draft = process.argv.includes('--draft');
  const out = path.join(ROOT, draft ? '.cache/og-monument-draft.png' : MONUMENT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const size = draft ? { w: 1200, h: 630, samples: 64 } : { w: 2400, h: 1260, samples: 256 };
  const r = spawnSync(process.env.BLENDER || installed || 'blender', ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(ROOT, 'scripts/brand/og-monument.py'), '--', JSON.stringify({ ...size, out, faces: FACES })], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`Blender: ${r.error?.message ?? (r.stdout + r.stderr).slice(-1500)}`);
  console.log('[og]', path.relative(ROOT, out), fs.statSync(out).size, 'bytes');
}
