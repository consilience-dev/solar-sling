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
const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
page.on(
  'console',
  (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text().slice(0, 300)),
);
page.on('pageerror', (e) => console.log('page:', e.message));
await page.goto('http://localhost:4310/');
await page.waitForSelector('.panel:not([hidden])', { timeout: 80_000 });
await page.waitForTimeout(6000);
await page.getByRole('button', { name: '24,000' }).click();
await page.evaluate(() => window.__world.flight.setRound(18));
await page.waitForTimeout(8000);
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(3000);
await page.keyboard.up('ArrowUp');
console.log(
  JSON.stringify(
    await page.evaluate(() => {
      const { flight, pieces, time } = window.__world;
      return {
        hand: flight.isByHand,
        high: flight.high,
        at: flight.at,
        time,
        show: pieces.show.length,
        words: document.querySelector('#page').textContent,
      };
    }),
  ),
);
await browser.close();
server.kill();
process.exit(0);
