/**
 * Puts the parts of the film page together: node film-put.mjs CODE JOINED OUT [FILM]
 * CODE holds the built page, JOINED is the folder of the joined film. FILM is where film.json, mix.mp3 and voice/ are,
 * JOINED/film unless named. It needs nothing but Node, so a copy of it lives beside the film and works without the
 * repository.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const [code, from, to, film = join(from ?? '', 'film')] = process.argv.slice(2);
if (!to) throw new Error('Usage: film-put.mjs CODE JOINED OUT [FILM]');
/** Shots that the plan gives to two engines, but that one draws alone. */
const ALONE = { 18: 'inside', 34: 'inside' };

rmSync(to, { recursive: true, force: true });
cpSync(code, to, { recursive: true });
for (const root of [join(code, 'engines'), join(from, 'film', 'engines')])
  if (existsSync(root)) cpSync(root, join(to, 'engines'), { recursive: true });
const engines = Object.fromEntries(
  readdirSync(join(to, 'engines'))
    .filter((name) => existsSync(join(to, 'engines', name, 'engine.js')))
    .map((name) => [name, `engines/${name}/engine.js`]),
);
/** An engine with a file named `webgl` beside it draws with WebGL. */
const webgl = Object.keys(engines).filter((name) => existsSync(join(to, 'engines', name, 'webgl')));

// The words stand in the plan, one line each: "- D01: MIRA You still awake?"
const plan = JSON.parse(readFileSync(join(film, 'film.json'), 'utf8'));
const lines = readFileSync(join(from, 'sequence.md'), 'utf8').matchAll(/^- (D\w+): [A-Z]+ (.+)$/gm);
const words = new Map([...lines].map(([, id, text]) => [id, text]));
for (const v of plan.voice) v.words ??= words.get(v.id);
for (const s of plan.shots) s.engine = ALONE[s.id] ?? s.engine;
const mix = plan.mix && existsSync(join(film, plan.mix)) ? plan.mix : undefined;
if (mix) cpSync(join(film, mix), join(to, mix));
const { length, shots, voice } = plan;
writeFileSync(join(to, 'film.json'), JSON.stringify({ length, shots, voice, mix }));

const tracks = ['voice/tracks/tracks.json', 'voice/tracks.json'].find((f) =>
  existsSync(join(film, f)),
);
if (tracks) {
  cpSync(join(film, tracks), join(to, 'tracks.json'));
  cpSync(join(from, 'mouth', 'mouth.js'), join(to, 'mouth.js'));
}
const mouths = tracks ? { module: 'mouth.js', tracks: 'tracks.json' } : undefined;

// Stills stand in for what has no engine yet. The newest look is in the ones named m, the others are named a and b.
const names = readdirSync(join(from, 'stills')).filter((n) => /^[0-9]+[a-z]?-.*\.jpg$/.test(n));
mkdirSync(join(to, 'stills'), { recursive: true });
const stills = {};
for (const { id, engine } of shots) {
  if (engine === 'outside') continue;
  const mine = names.filter((n) => n.startsWith(`${id}-`) && !n.includes('window'));
  const made = mine.filter((n) => /-m\d*\.jpg$/.test(n));
  const best = (made.length ? made : mine).sort();
  stills[id] = best.map((n) => `stills/${n}`);
  for (const n of best) cpSync(join(from, 'stills', n), join(to, 'stills', n));
}
writeFileSync(join(to, 'parts.json'), JSON.stringify({ engines, webgl, stills, mouths }));

const minutes = `${Math.floor(length / 60)}:${String(Math.round(length % 60)).padStart(2, '0')}`;
console.log(`${shots.length} shots, ${minutes}. Engines: ${Object.keys(engines).join(', ')}.`);
console.log(`Sound: ${mix ?? 'none yet'}. Mouth tracks: ${tracks ? 'yes' : 'none yet'}.`);
const bare = shots.filter((s) => s.engine !== 'outside' && !stills[s.id].length).map((s) => s.id);
if (bare.length) console.log(`No still to stand in: ${bare.join(', ')}`);
