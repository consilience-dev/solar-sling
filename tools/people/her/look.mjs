/**
 * node tools/people/her/look.mjs jobs.json [--out out/people/her]
 * Photographs her. jobs.json is a list of pictures: { name, view, size, scale, look, light, expr, head, steps } (see `shot` in
 * look.js). A job with `run` runs that text in the page and saves what it returns as <name>.json.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launch, watchErrors } from '../../browser.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const HERE = fileURLToPath(new URL('.', import.meta.url));
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: 'out/people/her' },
    query: { type: 'string', default: '' },
    drawn: { type: 'string', default: '/mnt/project-files/people-her/portrait' },
    lab: { type: 'string', default: join(ROOT, '../ndr3svt/humanlab') },
  },
});
const TYPES = {
  ...{ '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' },
  ...{ '.json': 'application/json', '.html': 'text/html' },
};
const MAP = { three: '/three/three.webgpu.js', 'three/webgpu': '/three/three.webgpu.js' };
const PAGE = `<!DOCTYPE html><script type="importmap">${JSON.stringify({
  imports: { ...MAP, 'three/tsl': '/three/three.tsl.js' },
})}</script><canvas></canvas><script type="module" src="/her/look.js"></script>`;
const DIRS = [
  ['/drawn/', resolve(args.drawn)],
  ['/faces/js/', join(resolve(args.lab), 'site/js')],
  ['/faces/data/', join(resolve(args.lab), 'site/data')],
  ['/faces/', join(HERE, '../faces')],
  ['/her/', HERE],
  ['/three/', join(ROOT, 'out/people/three/package/build')],
];
const server = createServer((q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  // The page stands in faces/, because the skin looks for its pictures next to it.
  if (path === '/faces/') return r.setHeader('content-type', 'text/html').end(PAGE);
  const [from, dir] = DIRS.find(([d]) => path.startsWith(d)) ?? [];
  const file = dir && join(dir, path.slice(from.length));
  if (!file || !existsSync(file)) return r.writeHead(404).end();
  r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(r);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const jobs = JSON.parse(readFileSync(positionals[0], 'utf8'));
const out = resolve(args.out);
mkdirSync(out, { recursive: true });
const browser = await launch();
try {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  await page.goto(`http://127.0.0.1:${server.address().port}/faces/?${args.query}`);
  await page.waitForFunction(() => window.her, null, { timeout: 300_000 });
  const error = await page.evaluate(() => window.her.error);
  if (error) throw new Error([error, ...errors].join('\n'));
  for (const job of jobs) {
    if (job.run) {
      const back = await page.evaluate((text) => new Function('her', text)(window.her), job.run);
      writeFileSync(join(out, `${job.name}.json`), JSON.stringify(back));
      continue;
    }
    const url = await page.evaluate((j) => window.her.shot(j), job);
    writeFileSync(join(out, `${job.name}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  if (errors.length) console.error([...new Set(errors)].slice(0, 8).join('\n'));
} finally {
  await browser.close();
  server.close();
}
