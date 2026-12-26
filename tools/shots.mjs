/**
 * npm run shots -- [--filter <substr>] [--only <id,id>] [--scale <0.25..1>] [--out <dir>] [--timeout <seconds>]
 * Renders each named shot in headless Chrome, saves PNGs and report.json, exits 1 on any failure.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { buildAndServe, launch, watchErrors } from './browser.mjs';
import { judge, measure } from './shot-metrics.mjs';

const DEFAULT_SIZE = { width: 1280, height: 720 };

const { values: args } = parseArgs({
  options: {
    filter: { type: 'string', default: '' },
    only: { type: 'string', default: '' },
    scale: { type: 'string', default: '1' },
    out: { type: 'string', default: 'out/shots' },
    timeout: { type: 'string', default: '60' },
  },
});
/** Exactly these, by id. */
const only = args.only ? new Set(args.only.split(',')) : null;
/** Studies that are drawn many times over need minutes. */
const TIMEOUT_MS = Number(args.timeout) * 1000;
const scale = Number(args.scale);
if (!(scale >= 0.25 && scale <= 1)) {
  console.error('--scale must be between 0.25 and 1');
  process.exit(2);
}

/** Asks the built page, because one *.shot.ts file may define several shots. */
async function listShots(browser, url) {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  // The page names shot files that fail to load. Anything else uncaught ends the run at once.
  const crashed = new Promise((_, reject) => page.once('pageerror', reject));
  crashed.catch(() => {});
  try {
    await page.goto(`${url}?shot=`);
    await Promise.race([
      page.waitForFunction(() => window.__shot?.ids, null, { timeout: TIMEOUT_MS }),
      crashed,
    ]);
    return await page.evaluate(() => window.__shot);
  } catch (e) {
    throw new Error(`could not list shots: ${[...new Set([...errors, e.message])].join('; ')}`);
  } finally {
    await page.close();
  }
}

async function capture(browser, url, id) {
  const started = performance.now();
  const context = await browser.newContext({ viewport: DEFAULT_SIZE, deviceScaleFactor: scale });
  const result = { id, ok: false, failures: [], seconds: 0 };
  let timer;
  try {
    const page = await context.newPage();
    const errors = watchErrors(page);
    // The harness may never report after an uncaught error, so do not wait for it.
    const crashed = new Promise((resolve) => page.once('pageerror', resolve));
    const work = async () => {
      await page.goto(`${url}?shot=${encodeURIComponent(id)}&scale=${scale}`);
      await page.waitForFunction(() => window.__shot?.ready || window.__shot?.error, null, {
        timeout: TIMEOUT_MS,
      });
      const shot = await page.evaluate(() => window.__shot);
      if (shot.error) throw new Error(shot.error);
      await page.setViewportSize({ width: shot.meta.width, height: shot.meta.height });
      const png = await page.screenshot({ timeout: TIMEOUT_MS });
      writeFileSync(join(args.out, `${id}.png`), png);
      result.metrics = measure(PNG.sync.read(png).data);
      result.failures.push(...judge(result.metrics, shot.meta.expect));
    };
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timed out after ${TIMEOUT_MS} ms`)), TIMEOUT_MS);
    });
    const running = work();
    running.catch(() => {}); // the race may already have settled when this rejects
    try {
      await Promise.race([running, timeout, crashed]);
    } catch (e) {
      result.failures.push(e.message);
    }
    result.failures.push(...errors);
  } finally {
    clearTimeout(timer);
    await context.close();
  }
  result.ok = result.failures.length === 0;
  result.seconds = Number(((performance.now() - started) / 1000).toFixed(2));
  return result;
}

mkdirSync(args.out, { recursive: true });
const server = await buildAndServe();
const browser = await launch();
const shots = [];
try {
  const listed = await listShots(browser, server.url);
  const ids = listed.ids.filter((id) => id.includes(args.filter) && (!only || only.has(id)));
  const broken = only ? [] : listed.problems.filter((p) => basename(p.file).includes(args.filter));
  if (ids.length + broken.length === 0)
    throw new Error(`no shot matches '${args.only || args.filter}'`);
  for (const { file, message } of broken) {
    shots.push({ id: file, ok: false, failures: [message], seconds: 0 });
    console.log(`FAIL ${file}\n       ${message}`);
  }
  for (const id of ids) {
    const r = await capture(browser, server.url, id);
    shots.push(r);
    const m = r.metrics;
    const stats = m
      ? `luma ${m.luma.toFixed(3)} coverage ${m.coverage.toFixed(3)} clipped ${m.clipped.toFixed(4)}`
      : '';
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${id} ${r.seconds}s ${stats}`);
    for (const f of r.failures) console.log(`       ${f}`);
  }
} finally {
  await browser.close();
  await server.close();
}
const failed = shots.filter((s) => !s.ok).length;
writeFileSync(
  join(args.out, 'report.json'),
  `${JSON.stringify({ scale, failed, shots }, null, 2)}\n`,
);
console.log(`shots: ${shots.length - failed}/${shots.length} ok, written to ${args.out}`);
process.exit(failed > 0 ? 1 : 0);
