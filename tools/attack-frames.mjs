/**
 * node tools/attack-frames.mjs --times 3,20 [--size 960x540] [--style film] [--view claw] [--out out/attack]
 *
 * Draws the built page of the attack (`npm run attack:build`) in headless Chrome and saves one picture for each time, in
 * seconds. The recorded fire is copied beside the page from --fire first, if that folder is there.
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const { values: args } = parseArgs({
  options: {
    times: { type: 'string', default: '3' },
    size: { type: 'string', default: '960x540' },
    style: { type: 'string', default: 'real' },
    view: { type: 'string', default: 'film' },
    out: { type: 'string', default: 'out/attack' },
    // One of the small ships by itself: which,turn,rise,metres away,lens[,legs]; several with a space between them.
    boat: { type: 'string' },
    fire: { type: 'string', default: '/mnt/project-files/handoff/ATTACK' },
  },
});
const root = join(import.meta.dirname, '..');
for (const name of ['fire-heat.webp', 'fire-cover.webp'])
  if (existsSync(join(args.fire, name)))
    copyFileSync(join(args.fire, name), join(root, 'dist-attack', name));
const [width, height] = args.size.split('x').map(Number);
mkdirSync(args.out, { recursive: true });
const server = await preview({
  configFile: join(root, 'vite.attack.config.ts'),
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const browser = await launch();
let errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  errors = watchErrors(page);
  await page.goto(`${server.resolvedUrls.local[0]}?step`);
  await page.waitForFunction(
    () => window.attack || document.getElementById('wait')?.textContent.startsWith('This did not'),
    null,
    { timeout: 90_000 },
  );
  if (!(await page.evaluate(() => Boolean(window.attack)))) throw new Error(errors.join('\n'));
  for (const [i, one] of (args.boat?.split(' ') ?? []).entries()) {
    const url = await page.evaluate((list) => {
      const [which, x, y, far, fov, legs] = list;
      const { stage } = window.attack;
      const turn = { x, y, zoom: 1 };
      Object.assign(stage.mode, {
        view: 'boat',
        turn,
        boat: { which, far, fov, legs: Boolean(legs) },
      });
      stage.draw(1);
      return document.querySelector('canvas').toDataURL('image/jpeg', 0.95);
    }, one.split(',').map(Number));
    const file = join(args.out, `boat-${i}.jpg`);
    writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(file);
  }
  if (!args.boat)
    for (const time of args.times.split(',').map(Number)) {
      const start = Date.now();
      const url = await page.evaluate(
        ([t, style, view]) => {
          const { stage } = window.attack;
          Object.assign(stage.mode, { style, view });
          stage.draw(t);
          return document.querySelector('canvas').toDataURL('image/jpeg', 0.93);
        },
        [time, args.style, args.view],
      );
      const file = join(
        args.out,
        `${args.view}-${args.style}-${time.toFixed(2).padStart(5, '0')}.jpg`,
      );
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(file, `${Date.now() - start} ms`);
    }
} finally {
  await browser.close();
  await server.close();
}
for (const error of errors) console.error(error);
process.exit(errors.length > 0 ? 1 : 0);
