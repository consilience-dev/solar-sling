/**
 * npm run proto:play -- --pilot green|late|blind|stubborn --seed 100 --systems 2 --out <folder> [--start look|flying] [--no-guide] [--no-build]
 * Plays the slingshot prototype's page with a scripted player and saves what a player would see: a frame a second,
 * one for each thing that happens, and run.json with the list. The frames need no GPU: time is stepped by hand.
 *
 * green: lets go on the first green arrow from gold on. late: waits for MAX first. blind: lets go at any time and
 * never steers. stubborn: never lets go, so every line snaps, and never steers either. --start flying ticks "Flying start", so both ways in can be compared.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build, preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const TUNING = {
  /** Ticks between two looks at the game: 30 decisions a second. */
  stride: 4,
  ticksPerSecond: 120,
  /** Real seconds of play after which a run is given up. */
  patience: 240,
  /** Seconds after the grab between which the blind player lets go. */
  blind: [0.7, 2.3],
  /** The others let go this long before the snap, green or not. */
  lastCall: 0.05,
  /** Smallest turn worth steering for, rad. */
  slack: 0.06,
  /** Ticks for a lesson's card to come up, and for the picture to follow an event. */
  settle: { lesson: 60, look: 30 },
  /** Ticks from an event to its frame, by which time its number and its flash are up. */
  after: { release: 14, hit: 10, snap: 10, rung: 40, gate: 110, boost: 6, grab: 6, dead: 40 },
};
/** Things that get a frame of their own every time. The others get one the first few times. */
const ALWAYS = new Set(['hit', 'snap', 'rung', 'gate', 'dead']);
const FIRST_TIMES = 3;

const { values: args } = parseArgs({
  options: {
    pilot: { type: 'string', default: 'green' },
    seed: { type: 'string', default: '100' },
    systems: { type: 'string', default: '2' },
    out: { type: 'string', default: 'out/proto-play' },
    start: { type: 'string', default: 'look' },
    'no-guide': { type: 'boolean', default: false },
    'no-build': { type: 'boolean', default: false },
  },
});
const { pilot, out } = args;
if (!['green', 'late', 'blind', 'stubborn'].includes(pilot))
  throw new Error(`no such pilot: ${pilot}`);
const seed = Number(args.seed);
const systems = Number(args.systems);

/** Repeatable numbers from 0 to 1. */
function random(state) {
  let a = state >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const configFile = fileURLToPath(
  new URL('../src/app/proto/sling/page/vite.config.ts', import.meta.url),
);
if (!args['no-build']) await build({ configFile, logLevel: 'warn' });
const server = await preview({
  configFile,
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 4190, strictPort: false, open: false },
});
const browser = await launch();
await rm(join(out, 'frames'), { recursive: true, force: true });
await mkdir(join(out, 'frames'), { recursive: true });

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = watchErrors(page);
await page.goto(server.resolvedUrls.local[0]);
await page.waitForFunction(() => window.__proto?.ready === true, null, { timeout: 60_000 });

const happened = [];
const counts = new Map();
let played = 0;
let frames = 0;

const step = (n) => page.evaluate((n) => window.__proto.step(n, false), n);
const state = () => page.evaluate(() => window.__proto.state());
const set = (input) => page.evaluate((i) => window.__proto.setInput(i), input);
async function shoot(label) {
  const name = `${String(frames++).padStart(3, '0')}-${played.toFixed(1).padStart(5, '0')}s-${label}.jpg`;
  await page.evaluate(() => window.__proto.draw());
  await page.screenshot({ path: join(out, 'frames', name), type: 'jpeg', quality: 85 });
  return name;
}
/** True for the first few of a kind, and always for the rare ones. */
function isWorthAFrame(kind) {
  const n = (counts.get(kind) ?? 0) + 1;
  counts.set(kind, n);
  return ALWAYS.has(kind) || n <= FIRST_TIMES;
}

const chance = random(seed);
let letGoAfter = 0;
let heldFor = 0;
let rest = 0;
let lastSecond = -1;
let look = -1;
let lesson = null;
const isTaught = !args['no-guide'];
const lessons = new Set();
let before = null;
/** Frames still to come: { at: seconds played, label, entry }. */
const due = [];

if (args.start === 'flying') await page.keyboard.press('KeyF');
await shoot('start');
await page.evaluate((o) => window.__proto.start(o), { seed, guide: isTaught });

function controls(s) {
  if (s.mode === 'held') {
    heldFor += TUNING.stride / TUNING.ticksPerSecond;
    // The guide asks for the first release itself.
    if (isTaught && !lessons.has('release')) return { hold: true, steer: 0, boost: false };
    if (pilot === 'stubborn') return { hold: true, steer: 0, boost: false };
    const isReady =
      pilot === 'blind'
        ? heldFor >= letGoAfter
        : s.left <= TUNING.lastCall ||
          (s.isGood && (pilot === 'late' ? s.isMax : s.stage !== 'white'));
    return { hold: !isReady, steer: 0, boost: false };
  }
  if (heldFor > 0 || letGoAfter === 0) {
    const [from, to] = TUNING.blind;
    letGoAfter = from + chance() * (to - from);
    heldFor = 0;
  }
  // After a snap or a hit the key has to come up once before the next grab.
  if (rest > 0) {
    rest--;
    return { hold: false, steer: 0, boost: false };
  }
  const isOff = ['green', 'late'].includes(pilot) && !s.isGood && Math.abs(s.turn) > TUNING.slack;
  const hold = !isTaught || lessons.has('hold');
  return { hold, steer: isOff ? Math.sign(s.turn) : 0, boost: false };
}

async function answer(id) {
  if (id === 'hold') await set({ hold: true });
  else if (id === 'release') await set({ hold: false });
  else if (id === 'boost') await set({ boost: true });
  else await page.keyboard.press('KeyG');
}

for (;;) {
  const s = await state();
  for (const e of s.events) {
    if (e.type === 'snap' || e.type === 'hit') rest = 3;
    const entry = { at: Number(played.toFixed(2)), system: s.system, percent: s.percent, ...e };
    happened.push(entry);
    if (e.type in TUNING.after && isWorthAFrame(e.type))
      due.push({ at: played + TUNING.after[e.type] / TUNING.ticksPerSecond, label: e.type, entry });
  }
  for (const d of due.splice(0)) {
    if (d.at > played + 1e-6) due.push(d);
    else d.entry.frame = await shoot(d.label);
  }
  if (s.phase === 'end') {
    await step(TUNING.settle.look);
    await shoot('end');
    break;
  }
  if (played > TUNING.patience) {
    happened.push({ at: played, system: s.system, type: 'given-up' });
    break;
  }
  if (s.phase === 'look') {
    if (s.system >= systems) break;
    if (look !== s.system) {
      look = s.system;
      await set({ hold: false, boost: false, steer: 0 });
      await step(TUNING.settle.look);
      const entry = { at: Number(played.toFixed(2)), system: s.system, percent: s.percent };
      happened.push({ ...entry, type: 'look', frame: await shoot(`look-${s.system}`) });
      await page.keyboard.press('Space');
    }
    await step(TUNING.stride);
    continue;
  }
  if (s.lesson) {
    if (s.lesson !== lesson) {
      lesson = s.lesson;
      lessons.add(lesson);
      await step(TUNING.settle.lesson);
      const entry = { at: Number(played.toFixed(2)), system: s.system, percent: s.percent };
      const frame = await shoot(`lesson-${lesson}`);
      happened.push({ ...entry, type: 'lesson', id: lesson, frame });
    }
    await answer(lesson);
    await step(TUNING.stride);
    continue;
  }
  if (s.phase === 'fly') {
    if (s.system >= systems) break;
    if (look !== s.system) {
      look = s.system;
      await shoot(`flying-start-${s.system}`);
    }
    const held = s.mode === 'held';
    if (held && s.stage !== before?.stage && isWorthAFrame(s.stage)) await shoot(s.stage);
    if (held && s.isGood && !before?.isGood && isWorthAFrame('green')) await shoot('green');
    if (!held && !s.isGood && before?.isGood !== false && isWorthAFrame('nowhere'))
      await shoot('nowhere');
    before = s;
    if (Math.floor(played) !== lastSecond) {
      lastSecond = Math.floor(played);
      await shoot('second');
    }
    await set(controls(s));
  }
  await step(TUNING.stride);
  played += TUNING.stride / TUNING.ticksPerSecond;
}

const left = await state();
const summary = {
  pilot,
  start: args.start,
  seed,
  seconds: Number(played.toFixed(1)),
  percent: left.percent,
  hull: left.hull,
  counts: Object.fromEntries(
    ['grab', 'release', 'snap', 'hit', 'boost', 'pickup', 'rung', 'gate'].map((type) => [
      type,
      happened.filter((e) => e.type === type).length,
    ]),
  ),
  errors,
};
await writeFile(join(out, 'run.json'), JSON.stringify({ ...summary, happened }, null, 2));
await browser.close();
await server.close();
console.log(JSON.stringify(summary));
console.log(`${frames} frames and run.json in ${out}`);
process.exit(errors.length > 0 ? 1 : 0);
