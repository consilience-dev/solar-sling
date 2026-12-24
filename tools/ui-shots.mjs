/**
 * node tools/ui-shots.mjs [--filter <substr>] [--only <id,id>] [--size 1280x720[,800x450]] [--out <dir>] [--scale <n>]
 * Screenshots the interface previews (src/ui/preview.html) from the Vite dev server.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const { values: args } = parseArgs({
  options: {
    filter: { type: 'string', default: '' },
    only: { type: 'string', default: '' },
    size: { type: 'string', default: '1280x720,800x450' },
    out: { type: 'string', default: 'out/ui-shots' },
    scale: { type: 'string', default: '1' },
  },
});

/** Exactly these, by id. */
const only = args.only ? new Set(args.only.split(',')) : null;
mkdirSync(args.out, { recursive: true });
const server = await createServer({
  root: join(import.meta.dirname, '..'),
  logLevel: 'warn',
  server: { host: '127.0.0.1', port: 4190 },
});
await server.listen();
const browser = await launch();
let failed = 0;
try {
  const probe = await browser.newPage();
  await probe.goto(`${server.resolvedUrls.local[0]}src/ui/preview.html`);
  await probe.waitForFunction(() => window.__ui?.ready, null, { timeout: 30_000 });
  const names = await probe.evaluate(() => window.__ui.names);
  await probe.close();
  for (const size of args.size.split(',')) {
    const [width, height] = size.split('x').map(Number);
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: Number(args.scale),
      // Numbers that count up show their final value.
      reducedMotion: 'reduce',
    });
    for (const id of names.filter((p) => p.includes(args.filter) && (!only || only.has(p)))) {
      const page = await context.newPage();
      const errors = watchErrors(page);
      try {
        await page.goto(`${server.resolvedUrls.local[0]}src/ui/preview.html?ui=${id}`);
        await page.waitForFunction(() => window.__ui?.ready, null, { timeout: 30_000 });
        await page.screenshot({
          path: join(args.out, `${id}-${size}.png`),
          animations: 'disabled',
        });
      } catch (e) {
        errors.push(e.message);
      }
      if (errors.length > 0) failed++;
      console.log(`${errors.length > 0 ? 'FAIL' : 'ok  '} ${id} ${size}`);
      for (const e of errors) console.log(`       ${e}`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed > 0 ? 1 : 0);
