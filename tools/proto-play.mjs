/**
 * npm run proto:play -- --pilot green|late|casual|blind|stubborn --seed 100 --systems 2 --out <folder> [--page sling|sling-c] [--start look|flying] [--pad] [--no-guide] [--no-words] [--no-build]
 * Plays the slingshot prototype's page with a scripted player and saves what a player would see: a frame a second,
 * one for each thing that happens, and run.json with the list. The frames need no GPU: time is stepped by hand.
 *
 * green: lets go on the first green arrow from gold on. late: waits for MAX first.
 * casual: the same, but every few holds lets go without looking, and boosts on the line. blind: lets go at any time and
 * never steers. stubborn: never lets go, so every line snaps, and never steers either. --start flying ticks "Flying start", so both ways in can be compared.
 * --no-words hides the sentences of the tour and leaves its light and the labels, to see what the pictures say alone.
 * --pad plays through a pretend Xbox controller alone, from the start card on, with a pause and a restart at the end.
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
  /** The casual player looks away in one hold of this many. */
  careless: 4,
  /** And presses this many looks at the game after a ring is in reach. */
  reaction: 5,
  /** The others let go this long before the snap, green or not. */
  lastCall: 0.05,
  /** Smallest turn worth steering for, rad. */
  slack: 0.06,
  /** Lessons whose light moves on to a second thing. */
  pointsTwice: ['fuel', 'orb'],
  /** Seconds of play after which the player with a controller pauses once. */
  pauseAt: 8,
  /** Ticks for a lesson's card to come up, and for the picture to follow an event. */
  settle: { lesson: 60, look: 30 },
  /** Ticks from an event to its frame, by which time its number and its flash are up. */
  after: {
    release: 14,
    hit: 10,
    snap: 10,
    rung: 40,
    gate: 110,
    boost: 30,
    pickup: 45,
    grab: 6,
    dead: 40,
  },
};
/** Things that get a frame of their own every time. The others get one the first few times. */
const ALWAYS = new Set(['hit', 'snap', 'boost', 'pickup', 'rung', 'gate', 'dead']);
const FIRST_TIMES = 3;

const { values: args } = parseArgs({
  options: {
    pilot: { type: 'string', default: 'green' },
    seed: { type: 'string', default: '100' },
    systems: { type: 'string', default: '2' },
    out: { type: 'string', default: 'out/proto-play' },
    start: { type: 'string', default: 'look' },
    page: { type: 'string', default: 'sling' },
    pad: { type: 'boolean', default: false },
    'no-words': { type: 'boolean', default: false },
    'no-guide': { type: 'boolean', default: false },
    'no-build': { type: 'boolean', default: false },
  },
});
const { pilot, out } = args;
if (!['green', 'late', 'casual', 'blind', 'stubborn'].includes(pilot))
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
  new URL(`../src/app/proto/${args.page}/page/vite.config.ts`, import.meta.url),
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
if (args.pad)
  await page.addInitScript(() => {
    const button = () => ({ value: 0, pressed: false, touched: false });
    const pad = {
      id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, button),
      vibrationActuator: {
        playEffect: async (_, effect) => {
          window.__pad.felt.push(effect);
          return 'complete';
        },
      },
    };
    window.__pad = {
      felt: [],
      isThere: false,
      set(buttons, stick) {
        pad.axes[0] = stick;
        pad.buttons.forEach((b, i) => {
          b.pressed = buttons.includes(i);
          b.value = b.pressed ? 1 : 0;
        });
      },
    };
    // As in a browser: no controller until one of its buttons is pressed.
    navigator.getGamepads = () => (window.__pad.isThere ? [pad, null, null, null] : [null, null]);
  });
await page.goto(server.resolvedUrls.local[0]);
await page.waitForFunction(() => window.__proto?.ready === true, null, { timeout: 60_000 });

if (args['no-words'])
  await page.addStyleTag({ content: '.stop-card, .stop-arrow { display: none }' });

const happened = [];
const counts = new Map();
let played = 0;
let frames = 0;

const step = (n) => page.evaluate((n) => window.__proto.step(n, false), n);
const state = () => page.evaluate(() => window.__proto.state());
const PAD = { a: 0, b: 1, x: 2, y: 3, menu: 9 };
const press = (buttons, stick = 0) =>
  page.evaluate(([b, s]) => window.__pad.set(b, s), [buttons, stick]);
/** A short press of one button. */
async function tap(id) {
  await press([id]);
  await step(TUNING.stride);
  await press([]);
  await step(TUNING.stride);
}
const set = ({ hold, boost, steer = 0 }) =>
  args.pad
    ? press([hold ? PAD.a : -1, boost ? PAD.b : -1], steer)
    : page.evaluate((i) => window.__proto.setInput(i), { hold, boost, steer });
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
let holds = 0;
let inReachFor = 0;
let rest = 0;
let lastSecond = -1;
let look = -1;
let lesson = null;
// Only prototype B has lessons that ask for a grab and a release.
const isTaught = !args['no-guide'] && args.page === 'sling';
const lessons = new Set();
let before = null;
let hasPaused = false;
/** Frames still to come: { at: seconds played, label, entry }. */
const due = [];

if (args.start === 'flying') await page.keyboard.press('KeyF');
await step(TUNING.settle.look);
await shoot('start');
if (args.pad) {
  await page.evaluate(() => {
    window.__pad.isThere = true;
  });
  await press([PAD.b], 1);
  await step(TUNING.stride);
  await shoot('start-controller-found');
  await press([]);
  await step(TUNING.settle.lesson);
  await tap(PAD.a);
  await page.waitForFunction(() => ['look', 'fly'].includes(window.__proto.state().phase));
} else await page.evaluate((o) => window.__proto.start(o), { seed, guide: !args['no-guide'] });

function controls(s) {
  if (s.mode === 'held') {
    heldFor += TUNING.stride / TUNING.ticksPerSecond;
    // The guide asks for the first release itself.
    if (isTaught && !lessons.has('release')) return { hold: true, steer: 0, boost: false };
    if (pilot === 'stubborn') return { hold: true, steer: 0, boost: false };
    const isCasual = pilot === 'casual';
    const isBlind = pilot === 'blind' || (isCasual && holds % TUNING.careless === 0);
    const isReady = isBlind
      ? heldFor >= letGoAfter
      : s.left <= TUNING.lastCall ||
        (s.isGood && (pilot === 'late' || isCasual ? s.isMax : s.stage !== 'white'));
    const boost = isCasual && s.stage === 'gold' && s.boost > 0;
    return { hold: !isReady, steer: 0, boost };
  }
  if (heldFor > 0 || letGoAfter === 0) {
    const [from, to] = TUNING.blind;
    letGoAfter = from + chance() * (to - from);
    heldFor = 0;
    holds++;
  }
  // After a snap or a hit the key has to come up once before the next grab.
  if (rest > 0) {
    rest--;
    return { hold: false, steer: 0, boost: false };
  }
  const isOff =
    ['green', 'late', 'casual'].includes(pilot) && !s.isGood && Math.abs(s.turn) > TUNING.slack;
  // The casual player presses when the ring is there, and a moment late.
  inReachFor = s.inReach ? inReachFor + 1 : 0;
  const hold = pilot === 'casual' ? inReachFor > TUNING.reaction : !isTaught || lessons.has('hold');
  return { hold, steer: isOff ? Math.sign(s.turn) : 0, boost: false };
}

async function answer(id) {
  if (id === 'hold') await set({ hold: true });
  else if (id === 'release') await set({ hold: false });
  else if (id === 'boost') await set({ boost: true });
  else if (args.pad) await tap(PAD.a);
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
    await set({ hold: false, boost: false });
    // The card takes no press before a moment has passed.
    await step(TUNING.ticksPerSecond);
    await shoot('end');
    if (args.pad) await tap(PAD.a);
    else await page.keyboard.press('Space');
    await page.waitForFunction(() => ['look', 'fly'].includes(window.__proto.state().phase), null, {
      timeout: 9000,
    });
    await step(TUNING.settle.look);
    await shoot('again');
    break;
  }
  if (played > TUNING.patience) {
    happened.push({ at: played, system: s.system, type: 'given-up' });
    break;
  }
  if (s.phase === 'look' && !s.lesson) {
    if (s.system >= systems) break;
    if (look !== s.system) {
      await set({ hold: false, boost: false, steer: 0 });
      await step(TUNING.settle.look);
      // The tour of a new system comes first.
      if ((await state()).lesson) continue;
      look = s.system;
      const entry = { at: Number(played.toFixed(2)), system: s.system, percent: s.percent };
      happened.push({ ...entry, type: 'look', frame: await shoot(`look-${s.system}`) });
      if (args.pad) await tap(PAD.a);
      else await page.keyboard.press('Space');
    }
    await step(TUNING.stride);
    continue;
  }
  if (s.lesson && s.system < systems) {
    if (s.lesson !== lesson) {
      lesson = s.lesson;
      lessons.add(lesson);
      await step(TUNING.settle.lesson);
      const entry = { at: Number(played.toFixed(2)), system: s.system, percent: s.percent };
      const frame = await shoot(`lesson-${lesson}`);
      happened.push({ ...entry, type: 'lesson', id: lesson, frame });
      if (TUNING.pointsTwice.includes(lesson)) {
        await step(TUNING.ticksPerSecond);
        await shoot(`lesson-${lesson}-then`);
      }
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
    if (!held && s.inReach && !before?.inReach && isWorthAFrame('in-reach'))
      await shoot('in-reach');
    if (held && s.isGood && s.isMax && !before?.isMax && isWorthAFrame('max-green'))
      await shoot('max-green');
    if (!held && !s.isGood && before?.isGood !== false && isWorthAFrame('nowhere'))
      await shoot('nowhere');
    before = s;
    if (Math.floor(played) !== lastSecond) {
      lastSecond = Math.floor(played);
      await shoot('second');
    }
    if (args.pad && !hasPaused && played > TUNING.pauseAt && !held) {
      hasPaused = true;
      await tap(PAD.menu);
      await step(TUNING.ticksPerSecond);
      await shoot('paused');
      await tap(PAD.a);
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
  ...(args.pad && { rumbles: await page.evaluate(() => window.__pad.felt.length) }),
  errors,
};
await writeFile(join(out, 'run.json'), JSON.stringify({ ...summary, happened }, null, 2));
await browser.close();
await server.close();
console.log(JSON.stringify(summary));
console.log(`${frames} frames and run.json in ${out}`);
process.exit(errors.length > 0 ? 1 : 0);
