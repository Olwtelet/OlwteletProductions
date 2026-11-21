// Copies the loop of each composed track from scripts/audio/tracks.json (written by compose.mjs) to the site's manifest
// src/content/project-tracks.json (read by src/components/providers/projectTracks.ts). Run after compose.mjs:
//   node scripts/audio/sync-site-tracks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tracks = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/audio/tracks.json'), 'utf8')).tracks;
const projects = {};
for (const [uid, t] of Object.entries(tracks)) {
  if (!(t.loopEnd > t.loopStart)) throw new Error(`${uid}: invalid loop ${t.loopStart}..${t.loopEnd}`);
  const file = path.join(ROOT, 'public', t.src);
  if (!fs.existsSync(file)) throw new Error(`${uid}: ${t.src} is missing in public/`);
  projects[uid] = { src: t.src, loopStart: t.loopStart, loopEnd: t.loopEnd };
}
const out = {
  $meta: { note: 'Background track of each project page (src/components/providers/projectTracks.ts). Loop points in seconds, from scripts/audio/tracks.json (node scripts/audio/sync-site-tracks.mjs).' },
  projects,
};
fs.writeFileSync(path.join(ROOT, 'src/content/project-tracks.json'), JSON.stringify(out, null, 2) + '\n');
console.log('[tracks]', Object.entries(projects).map(([u, p]) => `${u} ${p.loopStart}..${p.loopEnd}`).join(', '));
