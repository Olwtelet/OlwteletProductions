// Filmes HD Online Grátis: brings to this site what the project page shows from the project itself. Nothing is drawn
// again here: the opening on the page is the site's own scene, with its own score, and the programme is its own data.
//   node scripts/brand/sync-filmes.mjs [path to the Filmes repository, default ../FHDOG]
// Then: node --no-warnings scripts/brand/build-content.mjs (the programme goes into projects.json).
//
//   scene      src/components/project/slices/filmes/scene/cena.js   byte for byte; never edited here
//   masks      public/assets/filmes/abertura-{larga,alta}.webp
//   score      public/assets/sounds/projects/filmes-abertura-{a,b}.mp3
//   fonts      public/fonts/filmes/ (Archivo and JetBrains Mono, SIL OFL 1.1)
//   programme  src/content/filmes-programacao.json (what the published session pages say)
// The commit each file came from and its hash stay in assets-src/projects/filmes-hd-online-gratis/abertura.json.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FROM = path.resolve(process.argv[2] ?? path.join(ROOT, '../FHDOG'));
const git = (...a) => execFileSync('git', ['-C', FROM, ...a], { encoding: 'utf8' }).trim();
if (git('status', '--porcelain', '--', 'public/assets', 'src/data')) throw new Error('the Filmes repository has uncommitted changes in what this script copies: commit them first');

const FILES = {
  'public/assets/js/local-abertura-cena.js': 'src/components/project/slices/filmes/scene/cena.js',
  'public/assets/img/site/abertura-larga.webp': 'public/assets/filmes/abertura-larga.webp',
  'public/assets/img/site/abertura-alta.webp': 'public/assets/filmes/abertura-alta.webp',
  'public/assets/audio/abertura-a.mp3': 'public/assets/sounds/projects/filmes-abertura-a.mp3',
  'public/assets/audio/abertura-b.mp3': 'public/assets/sounds/projects/filmes-abertura-b.mp3',
  'public/assets/fonts/tema/archivo-latin-wdth-normal.woff2': 'public/fonts/filmes/archivo-latin-wdth-variable.woff2',
  'public/assets/fonts/tema/jetbrains-mono-latin-wght-normal.woff2': 'public/fonts/filmes/jetbrains-mono-latin-variable.woff2',
};
const files = {};
for (const [from, to] of Object.entries(FILES)) {
  const bytes = fs.readFileSync(path.join(FROM, from));
  fs.mkdirSync(path.dirname(path.join(ROOT, to)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, to), bytes);
  files[to] = { from, sha256: createHash('sha256').update(bytes).digest('hex') };
}

// the programme, oldest first: only what the page shows
const dir = path.join(FROM, 'src/data/sessoes');
const sessions = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
  .filter((s) => !s.rascunho)
  .map((s) => ({
    slug: s.slug,
    title: s.titulo,
    short: s.tituloCurto ?? s.titulo,
    date: s.sessao.data,
    time: s.sessao.hora,
    end: s.sessao.fim ?? null,
    room: s.sessao.sala,
    headline: s.texto.manchete,
    reading: s.texto.leitura,
    films: s.filmes.map((f) => ({ year: f.ano, director: f.direcao, minutes: f.duracao, rating: f.classificacao })),
  }))
  .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
const commit = git('rev-parse', 'HEAD');
fs.writeFileSync(
  path.join(ROOT, 'src/content/filmes-programacao.json'),
  JSON.stringify({ $meta: { generator: 'scripts/brand/sync-filmes.mjs', source: 'https://filmeshdonlinegratis.vercel.app/', commit }, sessions }, null, 1) + '\n',
);
fs.writeFileSync(
  path.join(ROOT, 'assets-src/projects/filmes-hd-online-gratis/abertura.json'),
  JSON.stringify({ generator: 'scripts/brand/sync-filmes.mjs', repository: 'https://github.com/Olwtelet/FilmesHDOnlineGratis', commit, committed: git('log', '-1', '--format=%cI'), files }, null, 2) + '\n',
);
console.log(`[filmes] ${commit.slice(0, 8)}: ${Object.keys(files).length} files, ${sessions.length} sessions (${sessions[0].date} to ${sessions.at(-1).date})`);
