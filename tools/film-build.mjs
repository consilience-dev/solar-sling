/**
 * Puts the film page together in dist-film/: node tools/film-build.mjs <folder of the joined film>
 * From that folder come film/film.json, film/engines/<name>/ (each with an engine.js), film/voice/ and the stand-in
 * stills. Its files are private and stay out of the repository.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse } from 'node:path';

const root = join(import.meta.dirname, '..');
const from = process.argv[2];
if (!from) throw new Error('Name the folder of the joined film');
const to = join(root, 'dist-film');
const vite = (...more) =>
  execFileSync(
    'npx',
    ['vite', 'build', '--config', 'vite.film.config.ts', '--logLevel', 'warn', ...more],
    {
      ...{ cwd: root, stdio: 'inherit' },
    },
  );
vite();
vite('--mode', 'outside');

const film = join(from, 'film');
for (const folder of ['voice', 'sound', 'engines'])
  if (existsSync(join(film, folder)))
    cpSync(join(film, folder), join(to, folder), { recursive: true });
const engines = Object.fromEntries(
  readdirSync(join(to, 'engines'))
    .filter((name) => existsSync(join(to, 'engines', name, 'engine.js')))
    .map((name) => [name, `engines/${name}/engine.js`]),
);
// The words stand in the plan, one line each: "- D01: MIRA You still awake?"
const plan = JSON.parse(readFileSync(join(film, 'film.json'), 'utf8'));
const lines = readFileSync(join(from, 'sequence.md'), 'utf8').matchAll(/^- (D\w+): [A-Z]+ (.+)$/gm);
const words = new Map([...lines].map(([, id, text]) => [id, text]));
for (const v of plan.voice) v.words ??= words.get(v.id);
// The plan may name a file without its ending. What isn't there yet stays silent.
const silent = [];
for (const c of [...plan.voice, ...plan.sounds]) {
  if (!c.file) continue;
  const path = join(film, c.file);
  const inside = existsSync(dirname(path)) ? readdirSync(dirname(path)) : [];
  const found = inside.find((n) => n === basename(path) || parse(n).name === basename(path));
  if (!found) silent.push(c.id);
  c.file = found ? `${dirname(c.file)}/${found}` : null;
}
writeFileSync(join(to, 'film.json'), JSON.stringify(plan));
// Only shots without an engine need a still.
const { shots } = plan;
const names = readdirSync(join(from, 'stills')).filter((n) => /^[0-9]+[a-z]?-.*\.jpg$/.test(n));
mkdirSync(join(to, 'stills'), { recursive: true });
const stills = {};
for (const { id, engine } of shots) {
  if (engine === 'outside') continue;
  const mine = names.filter((n) => n.startsWith(`${id}-`) && !n.includes('window'));
  // The newest look is in the ones named m, then a and b show how the shot moves.
  const made = mine.filter((n) => /-m\d*\.jpg$/.test(n));
  const best = made.length ? made : mine;
  stills[id] = best.sort().map((n) => `stills/${n}`);
  for (const n of best) cpSync(join(from, 'stills', n), join(to, 'stills', n));
}
// Mouths follow the recordings, once there are tracks for them.
const tracks = join(film, 'voice', 'tracks.json');
const mouths = existsSync(tracks) ? { module: 'mouth.js', tracks: 'voice/tracks.json' } : undefined;
if (mouths) cpSync(join(from, 'mouth', 'mouth.js'), join(to, 'mouth.js'));
writeFileSync(join(to, 'parts.json'), JSON.stringify({ engines, stills, mouths }));
const bare = Object.entries(stills).filter(([, s]) => !s.length);
console.log(
  `Engines: ${Object.keys(engines).join(', ')}. No still yet: ${bare.map(([id]) => id).join(', ') || 'none'}`,
);
if (silent.length) console.log(`Named in the plan, but no file yet: ${silent.join(', ')}`);
execFileSync('node', ['tools/check-dist.mjs', 'dist-film', '250'], { cwd: root, stdio: 'inherit' });
