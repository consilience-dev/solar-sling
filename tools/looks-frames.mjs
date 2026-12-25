/**
 * node tools/looks-frames.mjs --places star,hole-light --times 1,9 [--size 960x540] [--out out/looks]
 *
 * Draws the built page of the look in motion (`npm run looks:build`) in headless Chrome and saves a picture of each place
 * at each time, in seconds. `-light` after a place is its simplified version. Without a graphics card a picture takes seconds.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const { values: args } = parseArgs({
  options: {
    places: { type: 'string' },
    times: { type: 'string', default: '1' },
    size: { type: 'string', default: '960x540' },
    out: { type: 'string', default: 'out/looks' },
  },
});
const [width, height] = args.size.split('x').map(Number);
mkdirSync(args.out, { recursive: true });
const server = await preview({
  configFile: join(import.meta.dirname, '../vite.looks.config.ts'),
  logLevel: 'warn',
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const browser = await launch();
let errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  errors = watchErrors(page);
  await page.goto(`${server.resolvedUrls.local[0]}#step`);
  await page.waitForFunction(() => window.looks, null, { timeout: 120_000 });
  const all = await page.evaluate(() => window.looks.places);
  for (const spec of args.places?.split(',') ?? all) {
    const [place, level] = spec.split('-');
    await page.evaluate(
      ([id, isLight]) => {
        window.looks.setLight(isLight);
        return window.looks.show(id);
      },
      [place, level === 'light'],
    );
    let was = 0;
    for (const time of args.times.split(',').map(Number)) {
      const start = Date.now();
      const url = await page.evaluate((dt) => {
        const { view } = window.looks;
        // The second one has what the first has only just made, such as the mirror of the ship.
        view.draw(dt);
        view.finish();
        view.draw(0);
        return document.querySelector('canvas').toDataURL('image/png');
      }, time - was);
      was = time;
      const file = join(args.out, `${spec}-${time}.png`);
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
