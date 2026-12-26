/**
 * node tools/people/draw.mjs [--id story-crew] [--scale 0.5] [--rounds 4] [--lab <Human Lab's folder>] [--keep]
 * Draws Human Lab's people for a story still, then the still with them in it. See the README here.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { buildAndServe, launch, watchErrors } from '../browser.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'out/people');
const { values: args } = parseArgs({
  options: {
    id: { type: 'string', default: 'story-crew' },
    scale: { type: 'string', default: '1' },
    rounds: { type: 'string', default: '4' },
    lab: { type: 'string', default: join(ROOT, '../ndr3svt/humanlab') },
    /** Keeps the people of the last run and draws only the still. */
    keep: { type: 'boolean', default: false },
  },
});
const site = resolve(args.lab, 'site');
if (!existsSync(join(site, 'js/api.js'))) {
  console.error(`No Human Lab in ${args.lab}. The README here says how to get it.`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

const lab = {
  name: 'human-lab',
  configureServer(server) {
    server.middlewares.use('/lab/data', (q, r) => {
      const file = join(site, 'data', q.url.split('?')[0]);
      r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      createReadStream(file).pipe(r);
    });
    server.middlewares.use('/save', (q, r) => {
      const parts = [];
      q.on('data', (d) => parts.push(d));
      q.on('end', () => {
        writeFileSync(join(OUT, q.url.slice(1)), Buffer.concat(parts));
        r.end('ok');
      });
    });
  },
  // Human Lab keeps the softened skin to itself. The still needs it before the film curve.
  transform(code, file) {
    if (!file.endsWith('site/js/gfx.js')) return;
    const at = '    const out = Fn(() => {';
    if (!code.includes(at)) throw new Error('gfx.js has changed: no place to take the skin from');
    return code.replace(at, `    this.softSkin = v;\n${at}`);
  },
};

async function people(browser) {
  const three = (f) => join(OUT, 'three/package/build', f);
  const server = await createServer({
    ...{ root: join(ROOT, 'tools/people'), configFile: false, logLevel: 'warn', plugins: [lab] },
    cacheDir: join(OUT, '.vite'),
    server: { host: '127.0.0.1', port: 4190, hmr: false, fs: { allow: [ROOT, site] } },
    resolve: {
      alias: [
        { find: '@lab', replacement: join(site, 'js') },
        { find: '@', replacement: join(ROOT, 'src') },
        { find: 'three/webgpu', replacement: three('three.webgpu.js') },
        { find: 'three/tsl', replacement: three('three.tsl.js') },
        { find: /^three$/, replacement: three('three.module.js') },
      ],
    },
  });
  await server.listen();
  const page = await browser.newPage();
  const errors = watchErrors(page);
  page.on('console', (m) => m.type() === 'warning' && console.log(m.text().slice(0, 300)));
  try {
    const done = new Promise((ok, no) => {
      page.exposeFunction('__done', (e) => (e ? no(new Error(e)) : ok()));
      page.once('pageerror', no);
    });
    await page.exposeFunction('__say', (s) => console.log(s));
    await page.exposeFunction('__save', (f, b) =>
      writeFileSync(join(OUT, f), Buffer.from(b, 'base64')),
    );
    const { id, scale, rounds } = args;
    await page.goto(
      `${server.resolvedUrls.local[0]}?${new URLSearchParams({ id, scale, rounds })}`,
    );
    await done;
  } catch (e) {
    throw new Error([...new Set(errors), e.message].join('\n'));
  } finally {
    await page.close();
    await server.close();
  }
}

async function still(browser) {
  const server = await buildAndServe();
  try {
    const page = await browser.newPage({ deviceScaleFactor: Number(args.scale) });
    await page.route('**/people/*', (route) =>
      route.fulfill({ body: readFileSync(join(OUT, route.request().url().split('/').pop())) }),
    );
    await page.goto(`${server.url}?shot=${args.id}&scale=${args.scale}&people`);
    await page.waitForFunction(() => window.__shot?.ready || window.__shot?.error, null, {
      timeout: 1_800_000,
    });
    const shot = await page.evaluate(() => window.__shot);
    if (shot.error) throw new Error(shot.error);
    await page.setViewportSize({ width: shot.meta.width, height: shot.meta.height });
    await page.screenshot({ path: join(OUT, `${args.id}.png`), timeout: 120_000 });
  } finally {
    await server.close();
  }
}

const browser = await launch();
try {
  if (!args.keep) await people(browser);
  await still(browser);
  console.log(`written to ${join(OUT, `${args.id}.png`)}`);
} finally {
  await browser.close();
}
