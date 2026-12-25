/**
 * node tools/engines-frames.mjs --styles silk,storm --drives drift,push,boost [--ship saucer] [--view 0.62,0.34,11]
 *   [--size 960x540] [--out out/engines] [--film 24]
 *
 * Draws the built page of the engines (`npm run engines:build`) in headless Chrome and saves a picture of each style in each
 * state. With `--film` it saves so many frames in a row, 1/30 s apart. Without a graphics card a picture takes seconds.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const { values: args } = parseArgs({
  options: {
    styles: { type: 'string', default: 'silk,saber,ripples,storm,aurora' },
    drives: { type: 'string', default: 'drift,push,boost' },
    ship: { type: 'string', default: 'saucer' },
    view: { type: 'string', default: '0.62,0.34,11' },
    size: { type: 'string', default: '960x540' },
    out: { type: 'string', default: 'out/engines' },
    film: { type: 'string', default: '1' },
  },
});
const [width, height] = args.size.split('x').map(Number);
mkdirSync(args.out, { recursive: true });
const server = await preview({
  configFile: join(import.meta.dirname, '../vite.engines.config.ts'),
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const browser = await launch();
let errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  errors = watchErrors(page);
  await page.goto(`${server.resolvedUrls.local[0]}#step`);
  await page.waitForFunction(() => window.bench, null, { timeout: 300_000 });
  await page.evaluate(
    ([ship, view]) => {
      window.bench.look(...view);
      if (ship !== 'saucer') window.bench.setShip(ship);
    },
    [args.ship, args.view.split(',').map(Number)],
  );
  for (const style of args.styles.split(','))
    for (const drive of args.drives.split(',')) {
      const start = Date.now();
      await page.evaluate(
        ([id, way]) => {
          const { bench } = window;
          bench.setStyle(id);
          bench.setDrive(way === 'drift' ? 'drift' : 'push');
          bench.restart();
          for (let i = 0; i < 75; i++) bench.draw(1 / 30, false);
          if (way === 'boost') {
            bench.boost();
            for (let i = 0; i < 6; i++) bench.draw(1 / 30, false);
          }
        },
        [style, drive],
      );
      for (let i = 0; i < Number(args.film); i++) {
        const url = await page.evaluate(() => {
          window.bench.draw(1 / 30);
          return document.querySelector('canvas').toDataURL('image/png');
        });
        const n = args.film === '1' ? '' : `-${String(i).padStart(3, '0')}`;
        const file = join(args.out, `${args.ship}-${style}-${drive}${n}.png`);
        writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
        console.log(file, `${Date.now() - start} ms`);
      }
    }
} finally {
  await browser.close();
  await server.close();
}
for (const error of errors) console.error(error);
process.exit(errors.length > 0 ? 1 : 0);
