/**
 * npm run proto:keys -- --keys "Space 0-2.56, D 3.38+0.48, V 5.04+0.28" [--page pair] [--end 14] [--shots 5,7.5,end]
 *                       [--every 0.5] [--size 1280x720] [--out out/proto]
 *
 * Flies the built prototype in headless Chrome by keys on the flight's own clock, which may overlap: from one second to
 * another (`0-2.56`), or from a second on for so long (`3.38+0.48`). `--page` is the end of the page's address, such as
 * `pair` or `loop-grip10`. It prints a line every `--every` seconds and at each picture, and ends at `--end` or at the
 * end of the flight, whose card it reads out. `end` among the shots is a picture of that card. Keys are named as in
 * run-frames.mjs. They act to the nearest 1/120 s, and not in the first 0.03 s.
 *
 * `--pad "RT 0-5, LX=0.6 1-2.5, LY=-1 3+0.4, RB 2-8, A 3+0.1"` flies by an Xbox controller on the same clock, alone or
 * beside the keys: sticks LX, LY, RX, RY from -1 to 1 with right and up positive, LT and RT from 0 to 1, A B X Y LB RB,
 * L3 R3 VIEW MENU, and the D-pad UP DOWN LEFT RIGHT. The page reads it as it reads a real one, with its dead zone and
 * its way of turning for a controller. It has the buttons of the page's first preset: RT engine, LT reverse, LB and RB
 * roll, X sling, A dodge, R3 kick, Y camera.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';
import { eventsOf, holdsOf, padHoldsOf } from './run-frames-plan.mjs';

/** One step of the model, so that a key acts at the step that it is meant for. */
const FRAME = 1 / 120;
/** How long the card takes to come up once the flight has ended, s. */
const CARD = 2;

const { values: args } = parseArgs({
  options: {
    keys: { type: 'string', default: '' },
    pad: { type: 'string', default: '' },
    page: { type: 'string', default: '' },
    end: { type: 'string', default: '30' },
    shots: { type: 'string', default: '' },
    every: { type: 'string', default: '0.5' },
    size: { type: 'string', default: '1280x720' },
    out: { type: 'string', default: 'out/proto' },
  },
});
const [width, height] = args.size.split('x').map(Number);
const shots = args.shots.split(',').filter(Boolean);
const events = eventsOf({
  holds: holdsOf(args.keys),
  pad: padHoldsOf(args.pad),
  shots: shots.filter((shot) => shot !== 'end').map(Number),
  ...{ every: Number(args.every), end: Number(args.end), frame: FRAME },
});

/** Runs in the page before its own code: a controller as the browser shows one, which `__pad` moves. */
function plugIn() {
  const pad = {
    ...{ id: 'Xbox Wireless Controller', index: 0, connected: true, mapping: 'standard' },
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  window.__pad = (changes) => {
    for (const { kind, index, value } of changes) {
      if (kind === 'axis') pad.axes[index] = value;
      else pad.buttons[index] = { pressed: value > 0, touched: value > 0, value };
    }
  };
}

const whole = (...values) => values.map((v) => v.toFixed(0)).join(' ');
const lineOf = (b) => {
  const { sling, aim } = b;
  const words = [
    `${b.seconds.toFixed(2).padStart(6)} s`,
    `at ${whole(b.x, b.y, b.z)}`,
    `speed ${whole(Math.hypot(b.vx, b.vy, b.vz))} (${whole(b.vx, b.vy, b.vz)})`,
    `nose ${b.nose.map((v) => v.toFixed(2)).join(' ')}`,
    `charge ${b.charge.toFixed(2)}`,
    `out ${whole(b.out)}`,
    `fuel ${whole(100 * b.fuel)}`,
    `hits ${b.hits}`,
  ];
  if (sling)
    words.push(
      `sling ${whole(sling.length)} long, pull ${whole(sling.pull)}, at ${whole(sling.x, sling.y, sling.z)}`,
    );
  if (b.held) {
    const { endsIn, pass } = b.held;
    words.push(
      `held on: grip ${endsIn === null ? 'holds' : `ends in ${endsIn.toFixed(1)} s`}, ${pass ? `passes ${whole(pass.room)} cu off in ${pass.seconds.toFixed(1)} s` : 'no pass'}`,
    );
  }
  if (aim)
    words.push(
      `aim ${aim.isThrough ? 'through' : 'beside'}, ${whole(aim.aside)} from the middle in ${aim.seconds.toFixed(1)} s`,
    );
  if (b.outcome) words.push(b.outcome);
  return words.join(' · ');
};

mkdirSync(args.out, { recursive: true });
const server = await preview({
  configFile: join(import.meta.dirname, '../vite.proto.config.ts'),
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 4197, open: false },
});
const browser = await launch();
let errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  errors = watchErrors(page);
  if (args.pad) await page.addInitScript(plugIn);
  const address = ['manual', args.page].filter(Boolean).join('-');
  await page.goto(`${server.resolvedUrls.local[0]}#${address}`);
  await page.waitForFunction(() => window.__proto, null, { timeout: 90_000 });
  const brief = () => page.evaluate(() => window.__proto.brief());
  /** Only the last frame is drawn, and only for a picture. */
  const fly = (frames, isDrawn = false) =>
    page.evaluate(
      ([n, dt, drawn]) => {
        if (drawn) window.__proto.advance((n - 1) * dt, dt, 1e9);
        window.__proto.advance(drawn ? dt : n * dt, dt, 1e9);
      },
      [frames, FRAME, isDrawn],
    );
  const save = async (name) => {
    // The labels in HTML follow the frame by a moment.
    await page.waitForTimeout(100);
    const file = join(args.out, `${name}.png`);
    await page.screenshot({ path: file });
    return file;
  };

  await page.keyboard.press('Enter');
  // The page hears it in its next frame, and builds the picture before the clock starts.
  let now = await brief();
  for (let i = 0; i < 100 && !(now.seconds > 0); i++) {
    await fly(1);
    now = await brief();
  }
  if (now.cardUp || !(now.seconds > 0)) throw new Error('The flight did not begin.');
  const stepsFlown = () => Math.round(now.seconds / FRAME);
  for (const { frame, up, down, pad, isLine, isShot } of events) {
    // By the flight's own clock, since a frame of the page may now and then fly two steps or none.
    if (frame > stepsFlown()) await fly(frame - stepsFlown(), isShot);
    now = await brief();
    const file = isShot ? await save((frame * FRAME).toFixed(2).padStart(6, '0')) : '';
    if (isLine || now.outcome) console.log([lineOf(now), file].filter(Boolean).join('  '));
    if (now.outcome) break;
    for (const code of up) await page.keyboard.up(code);
    for (const code of down) await page.keyboard.down(code);
    if (pad) await page.evaluate((changes) => window.__pad(changes), pad);
  }
  if (now.outcome) {
    await fly(CARD / FRAME, true);
    const card = await page.evaluate(() => document.querySelector('.race-result')?.innerText);
    console.log((card ?? 'No card came up.').replace(/\s*\n\s*/g, ' | '));
  }
  if (shots.includes('end')) console.log(await save('end'));
} finally {
  await browser.close();
  await server.close();
}
for (const error of errors) console.error(error);
console.log(`${errors.length} page error(s)`);
process.exitCode = errors.length > 0 ? 1 : 0;
