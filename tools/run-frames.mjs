/**
 * npm run run:frames -- --pilot legend [--every 2] [--close 0.25] [--size 1280x720] [--out out/run]
 * npm run run:frames -- --keys "W+Space:2.5:start A:0.4 -:1:coast"
 *
 * Flies the built page of the first run in headless Chrome and saves pictures of it, with one line for each.
 * A pilot is one of `lighthouseLines()`. It is flown once without pictures, to learn when it comes to the gate: from
 * three seconds before the gate to four after it, and round the arrival, a picture is taken every `--close` seconds.
 * Keys are steps `keys:seconds[:name]`: keys joined by `+`, `-` for none. A step with a name saves its last frame. Keys
 * are letters, digits, Space, Shift, Up, Down, Left, Right, or any `KeyboardEvent.code`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';
import { codeOf, momentsOf, stepsOf } from './run-frames-plan.mjs';

const FRAME = 1 / 60;
/** So many frames are flown in one call, so that the page stays within reach. */
const BATCH = 60;
/** A pilot that has not come to the gate by then never does, s. */
const LONGEST = 120;

const { values: args } = parseArgs({
  options: {
    pilot: { type: 'string' },
    keys: { type: 'string' },
    every: { type: 'string', default: '2' },
    close: { type: 'string', default: '0.25' },
    size: { type: 'string', default: '1280x720' },
    out: { type: 'string', default: 'out/run' },
  },
});
if (!args.pilot === !args.keys) throw new Error('Give either --pilot <name> or --keys "<steps>".');
const [width, height] = args.size.split('x').map(Number);

mkdirSync(args.out, { recursive: true });
const server = await preview({
  configFile: join(import.meta.dirname, '../vite.run.config.ts'),
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 4195, open: false },
});
const browser = await launch();
let errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  errors = watchErrors(page);
  await page.goto(`${server.resolvedUrls.local[0]}#step`);
  await page.waitForFunction(() => window.step, null, { timeout: 90_000 });

  let frames = 0;
  /** Flies so many frames without a picture. Stops at the gate if asked to. */
  const fly = async (count, stopsAtGate = false) => {
    for (let left = count; left > 0; left -= BATCH) {
      const [flown, isThrough] = await page.evaluate(
        ([n, dt, stops]) => {
          let i = 0;
          // Only the opening comes before the first gate.
          const isThrough = () => window.session.run.results.length > 0;
          while (i < n && !(stops && isThrough())) {
            window.skip(dt);
            i++;
          }
          return [i, isThrough()];
        },
        [Math.min(left, BATCH), FRAME, stopsAtGate],
      );
      frames += flown;
      if (stopsAtGate && isThrough) return true;
    }
    return false;
  };
  /** Flies one frame, draws it, saves it and says what is in it. */
  const shoot = async (name) => {
    await page.evaluate((dt) => window.step(dt), FRAME);
    frames++;
    const now = await page.evaluate(() => {
      const { run, flight } = window.session;
      const { part, level } = run.moment;
      if (!run.system && run.results.length === 0)
        return { section: 'opening', left: run.moment.secondsLeft, level };
      const { x, y, z, vx, vy, vz, nose, charge, leg } = flight;
      const { normal, ...gate } = leg.destination;
      const speed = Math.hypot(vx, vy, vz);
      const degrees = (a) => {
        const dot = a.reduce((sum, v, i) => sum + v * normal[i], 0) / Math.hypot(...a);
        return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
      };
      return {
        section: run.system ? 'system' : part === 'arrived' ? 'arrival' : 'crossing',
        clock: run.results.reduce((sum, r) => sum + r.seconds, 0),
        inSection: run.system ? flight.seconds : part === 'arrived' ? 0 : run.crossed,
        ...{ speed, charge, level },
        toGate: Math.hypot(gate.x - x, gate.y - y, gate.z - z),
        askew: [degrees([vx, vy, vz]), degrees([...nose])],
      };
    });
    const file = join(args.out, `${name}.png`);
    await page.screenshot({ path: file });
    if (now.section === 'opening') {
      const { left, level } = now;
      console.log(`${file}  opening · ${left.toFixed(2)} s to go · level ${level.toFixed(1)}`);
      return;
    }
    const { section, clock, inSection, speed, charge, level, toGate, askew } = now;
    const words = [`${(clock + inSection).toFixed(2)} s`, section];
    if (section === 'system') {
      words.push(`speed ${speed.toFixed(0)}`, `charge ${charge.toFixed(2)}`);
      words.push(`${toGate.toFixed(0)} cu to the gate`);
      words.push(`course ${askew[0].toFixed(0)}° and nose ${askew[1].toFixed(0)}° off it`);
    } else words.push(`left with charge ${charge.toFixed(2)}`, `level ${level.toFixed(1)}`);
    console.log(`${file}  ${words.join(' · ')}`);
  };
  const at = (seconds) => Math.max(0, Math.round(seconds / FRAME) - frames - 1);

  await page.click('.go');
  if (args.pilot) {
    const begin = () => page.evaluate((name) => window.flyAs(name), args.pilot);
    await begin();
    // The system's picture is loaded before the clock starts.
    await page.waitForTimeout(500);
    if (!(await fly(LONGEST / FRAME, true)))
      throw new Error(`${args.pilot} never gets to the gate.`);
    const gate = frames * FRAME;
    const aboard = await page.evaluate(() => window.session.showing.total);
    await page.keyboard.press('KeyR');
    await page.evaluate(() => window.skip(0));
    await page.waitForTimeout(500);
    await begin();
    frames = 0;
    const times = momentsOf({ gate, aboard, every: Number(args.every), close: Number(args.close) });
    for (const seconds of times) {
      await fly(at(seconds));
      await shoot(`${args.pilot}-${seconds.toFixed(2).padStart(6, '0')}`);
    }
  } else {
    await page.waitForTimeout(500);
    for (const { keys, seconds, name } of stepsOf(args.keys)) {
      const codes = keys.map(codeOf);
      for (const code of codes) await page.keyboard.down(code);
      await fly(Math.max(0, Math.round(seconds / FRAME) - (name ? 1 : 0)));
      if (name) await shoot(name);
      for (const code of codes) await page.keyboard.up(code);
    }
  }
  const line = await page.textContent('.line');
  // The page takes each frame here to last as long as it should.
  if (line) console.log(line.replace(/ · longest frame.*/, ''));
} finally {
  await browser.close();
  await server.close();
}
for (const error of errors) console.error(error);
console.log(`${errors.length} page error(s)`);
process.exitCode = errors.length > 0 ? 1 : 0;
