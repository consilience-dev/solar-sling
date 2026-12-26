/**
 * node tools/people/hair/look.mjs --out out/people/hair [--views front,right,back,left] [--hair haircut.js]
 *   [--man thirties] [--light studio] [--near] [--quality 1] [--scale 1.4] [--move run --frames 24]
 * Photographs him from every side, or moving. `--head head.json` writes the bare head that groom.py starts from.
 */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launch, watchErrors } from '../../browser.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HERE = fileURLToPath(new URL('.', import.meta.url));
const VIEWS = {
  ...{ front: [0, 0.02], right: [-1.57, 0], back: [3.14, 0.05], left: [1.57, 0], top: [0, 1.2] },
  ...{ frontright: [-0.75, 0.03], frontleft: [0.75, 0.03] },
  ...{ backright: [-2.35, 0.08], backleft: [2.35, 0.08] },
};
/** How far the camera is (cm), how high it looks, and the picture's size. */
const FRAMING = { far: [78, 162, [560, 640]], near: [48, 165, [640, 560]] };
const text = (d) => ({ type: 'string', default: d });
const { values: args } = parseArgs({
  options: {
    ...{ out: text('out/people/hair'), views: text('front,right,back,left') },
    ...{ hair: text('haircut.js'), man: text('thirties'), light: text('studio') },
    ...{ quality: text('1'), scale: text('1.4'), frames: text('24') },
    ...{ near: { type: 'boolean' }, move: { type: 'string' }, head: { type: 'string' } },
    lab: text(join(ROOT, '../ndr3svt/humanlab')),
  },
});
const TYPES = {
  ...{ '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' },
  ...{ '.json': 'application/json', '.html': 'text/html' },
};
const MAP = { three: '/three/three.webgpu.js', 'three/webgpu': '/three/three.webgpu.js' };
const PAGE = `<!DOCTYPE html><script type="importmap">${JSON.stringify({
  imports: { ...MAP, 'three/tsl': '/three/three.tsl.js' },
})}</script><canvas></canvas><script type="module" src="/hair/look.js"></script>`;
const DIRS = [
  ['/faces/js/', join(resolve(args.lab), 'site/js')],
  ['/faces/data/', join(resolve(args.lab), 'site/data')],
  ['/faces/', join(HERE, '../faces')],
  ['/hair/', HERE],
  ['/three/', join(ROOT, 'out/people/three/package/build')],
];
const server = createServer((q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (path === '/') return r.setHeader('content-type', 'text/html').end(PAGE);
  const [from, dir] = DIRS.find(([d]) => path.startsWith(d)) ?? [];
  const file = dir && join(dir, path.slice(from.length));
  if (!file || !existsSync(file)) return r.writeHead(404).end();
  r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(r);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await launch();
try {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  const { hair, man, light, quality } = args;
  const query = new URLSearchParams({ hair, man, light, quality, ...(args.head && { bald: 1 }) });
  await page.goto(`http://127.0.0.1:${server.address().port}/?${query}`);
  await page.waitForFunction(() => window.look, null, { timeout: 180_000 });
  const error = await page.evaluate(() => window.look.error);
  if (error) throw new Error([error, ...errors].join('\n'));
  if (args.head) writeFileSync(args.head, JSON.stringify(await page.evaluate(() => look.head())));
  else {
    const out = resolve(args.out);
    mkdirSync(out, { recursive: true });
    const [d, y, size] = FRAMING[args.near ? 'near' : 'far'];
    const shot = async (name, v) => {
      const all = [...VIEWS[v], d, y, size, Number(args.scale)];
      const url = await page.evaluate((a) => look.view(...a), all);
      writeFileSync(join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    };
    const views = args.views.split(',');
    if (args.move) {
      await page.evaluate((w) => look.step(45, w), args.move);
      for (let i = 0; i < Number(args.frames); i++) {
        await page.evaluate((w) => look.step(1, w), args.move);
        await shot(`${args.move}-${String(i).padStart(3, '0')}`, views[0]);
      }
    } else for (const v of views) await shot(v, v);
    console.log(`written to ${out}`);
  }
} finally {
  await browser.close();
  server.close();
}
