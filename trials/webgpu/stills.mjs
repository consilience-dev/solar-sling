/**
 * Draws single pictures of the WebGPU test without a graphics card, by a slow stand-in (SwiftShader).
 * npm run webgpu:build, then: npm run webgpu:stills -- name:t=20 name2:t=28&run=2
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const FLAGS = [
  ...['--headless=new', '--no-sandbox', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
  ...['--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
  ...['--use-angle=vulkan', '--enable-unsafe-swiftshader'],
];
const KINDS = { html: 'text/html', js: 'text/javascript', css: 'text/css', jpg: 'image/jpeg' };
const root = join(import.meta.dirname, '../..');
const out = join(root, 'out/webgpu');
mkdirSync(out, { recursive: true });
const server = http
  .createServer((ask, answer) => {
    const name = ask.url.split('?')[0].replace(/^\/$/, '/index.html');
    try {
      const body = readFileSync(join(root, 'dist-webgpu', name));
      answer.setHeader('content-type', KINDS[name.split('.').pop()] ?? 'text/plain');
      answer.end(body);
    } catch {
      answer.statusCode = 404;
      answer.end();
    }
  })
  .listen(0);
const { port } = server.address();
const browser = await chromium.launch({
  executablePath: '/opt/pw-browsers/chromium',
  headless: true,
  args: FLAGS,
});
let failed = 0;
for (const shot of process.argv.slice(2)) {
  const [name, query = ''] = shot.split(':');
  const page = await browser.newPage();
  const words = new Set();
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) words.add(m.text().slice(0, 1500));
  });
  page.on('pageerror', (e) => words.add(`page: ${e.message}`));
  await page.goto(`http://localhost:${port}/?still&${query}`);
  let result;
  try {
    await page.waitForFunction(() => window.__out, null, {
      timeout: Number(process.env.WAIT ?? 100) * 1000,
    });
    result = await page.evaluate(() => window.__out);
  } catch (e) {
    const state = await page
      .evaluate(() => {
        const { pieces, time } = window.__world ?? {};
        return (
          pieces && {
            missing: pieces.missing,
            all: pieces.all.size,
            show: pieces.show.length,
            time,
          }
        );
      })
      .catch((f) => f.message);
    result = { error: e.message, state };
  }
  if (result.url)
    writeFileSync(join(out, `${name}.png`), Buffer.from(result.url.split(',')[1], 'base64'));
  if (result.error || words.size > 0) failed++;
  const { url: _, ...rest } = result;
  console.log(name, JSON.stringify(rest), [...words].slice(0, 5).join('\n'));
  await page.close();
}
await browser.close();
server.close();
process.exit(failed > 0 ? 1 : 0);
