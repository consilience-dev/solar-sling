/** Opens the real page on the slow stand-in for a graphics card, lets it run, presses keys, and takes a picture. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(import.meta.dirname, '../..');
const server = spawn(
  'npx',
  ['vite', 'preview', '--config', 'vite.webgpu.config.ts', '--port', '4310'],
  { cwd: root },
);
await new Promise((done) => setTimeout(done, 2500));
const args = [
  '--headless=new',
  '--no-sandbox',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-webgpu',
  '--use-webgpu-adapter=swiftshader',
  '--enable-features=Vulkan',
  '--use-vulkan=swiftshader',
  '--use-angle=vulkan',
  '--enable-unsafe-swiftshader',
];
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args });
const page = await browser.newPage({ viewport: { width: 240, height: 150 } });
page.on(
  'console',
  (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 300)),
);
page.on('pageerror', (e) => console.log('page:', e.message));
await page.goto('http://localhost:4310/?quick');
const t0 = Date.now();
await page.waitForSelector('.panel:not([hidden])', { timeout: 300_000 });
console.log(`flying after ${Date.now() - t0} ms`);
const state = () =>
  page.evaluate(() => {
    const { flight, pieces, time, herd } = window.__world;
    return {
      hand: flight.isByHand,
      high: flight.high,
      time,
      show: pieces.show.length,
      herd: herd.size,
    };
  });
console.log(JSON.stringify(await state()));
await page.waitForTimeout(6000);
console.log(JSON.stringify(await state()));
// A press without the wait for a still page: a frame takes seconds here.
await page.getByRole('button', { name: '24,000' }).dispatchEvent('click');
await page.evaluate(() => window.__world.flight.setRound(18));
await page.waitForTimeout(8000);
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(3000);
await page.keyboard.up('ArrowUp');
console.log(JSON.stringify(await state()));
await page.evaluate(() => window.__world.resize(64, 40, 1));
const result = page.locator('pre');
await result.waitFor({ timeout: 300_000 });
console.log(await result.textContent());
await browser.close();
server.kill();
process.exit(0);
