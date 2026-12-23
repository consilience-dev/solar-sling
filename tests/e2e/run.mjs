import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'out/e2e';
const TICKS_PER_CALL = 600;
const MAX_CALLS = 120;

/** The whole sign and every control of the title must show on a small window. */
async function titleFits(page, size) {
  const before = page.viewportSize();
  await page.setViewportSize(size);
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll('.title .logo, .title button, .title input')]
      .filter((e) => {
        const { left, top, right, bottom } = e.getBoundingClientRect();
        return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight;
      })
      .map((e) => e.textContent || e.tagName),
  );
  await page.setViewportSize(before);
  assert.deepEqual(cut, [], 'cut off on the title of a small window');
}

/** Plays the shortest run from the title to the end card and saves a picture of each kind of screen. */
export async function playRun(page, url) {
  mkdirSync(OUT, { recursive: true });
  const shot = (name) =>
    page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled' });
  const state = () => page.evaluate(() => window.__sling.state());
  /** Steps in small bites until `test` (a function of the state, as source text) holds. */
  const stepUntil = (test, ticks) =>
    page.evaluate(
      ([source, bite, limit]) => {
        const holds = new Function('s', `return ${source}`);
        for (let i = 0; i < limit && !holds(window.__sling.state()); i++) window.__sling.step(bite);
        return holds(window.__sling.state());
      },
      [test, ticks, (TICKS_PER_CALL * MAX_CALLS) / ticks],
    );
  /** Two frames, so the views have drawn the current state. */
  const draw = () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );

  await page.goto(`${url}?layers=4`);
  await page.waitForFunction(() => window.__sling?.ready === true, null, { timeout: 30_000 });
  await page.waitForTimeout(300);
  await shot('1-title');
  await titleFits(page, { width: 800, height: 450 });

  await page.evaluate(() => {
    window.__sling.step(0);
    window.__sling.startRun({ seed: 1 });
  });
  assert.equal((await state()).choosingLane, true, 'the home system offers its lanes');
  await draw();
  await shot('2-lane');
  await page.evaluate(() => {
    window.__sling.choose({ lane: 1 });
    window.__sling.autoplay(true);
  });
  assert.ok(await stepUntil('s.transit?.mode === 1 && s.transit.t > 3', 20), 'never tethered');
  await page.evaluate(() => window.__sling.step(25));
  await draw();
  await page.waitForTimeout(1500); // the camera glides to the tethered body
  await shot('3-transit');

  assert.ok(await stepUntil("s.mode === 'upgrade'", 10), 'never left the home system');
  await draw();
  await shot('4-upgrade');
  assert.ok(await stepUntil("s.mode === 'map'", 10), 'never reached the map');
  await draw();
  await shot('5-map');
  assert.ok(await stepUntil("s.mode === 'cruise' && s.cruise.z > 4100", 20), 'never flew a leg');
  await draw();
  await shot('6-cruise');

  assert.ok(await stepUntil("s.mode === 'ending'", TICKS_PER_CALL), 'the run never ended');
  await draw();
  await shot('7-ending');
  const end = await state();
  const stage = ['transit', 'upgrade', 'map', 'cruise'];
  assert.deepEqual(end.visited, [...stage, ...stage, ...stage, 'finale', 'ending']);
  assert.equal(end.run.status, 'won');
  assert.equal(end.run.phase, 'ended');
  assert.equal(end.run.layer, end.run.layers - 1);
  assert.equal(end.run.stages, 4);

  await playByHand(page);
}

/** The same start again with a real mouse and keyboard and the real clock. */
async function playByHand(page) {
  const mode = () => page.evaluate(() => window.__sling.mode());
  await page.evaluate(() => {
    window.__sling.autoplay(false);
    window.__sling.resume();
  });
  await page
    .getByRole('button', { name: /back to title/i })
    .last()
    .click();
  assert.equal(await mode(), 'title');
  await page.getByRole('button', { name: /new run/i }).click();
  await page.waitForFunction(() => window.__sling.state().choosingLane);
  await page.getByRole('button', { name: /centre lane/i }).click();
  await page.waitForFunction(() => window.__sling.state().transit?.t > 0.1);
  const before = await page.evaluate(() => window.__sling.state());
  await page.keyboard.down('KeyD');
  // Game time, because a slow machine may not draw a single frame in a fixed part of a second.
  await page.waitForFunction((t) => window.__sling.state().transit.t > t + 0.3, before.transit.t);
  await page.keyboard.up('KeyD');
  const after = await page.evaluate(() => window.__sling.state());
  assert.ok(after.transit.x > before.transit.x, 'D steers to the right');
  await page.setViewportSize({ width: 800, height: 450 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const held = await page.evaluate(() => window.__sling.state().transit.t);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__sling.state().transit.t), held, 'Escape pauses');
}

/** The game is published inside a sandboxed frame that may not submit forms. */
export async function startInSandbox(page, url) {
  await page.goto(url);
  await page.evaluate((src) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.src = src;
    document.body.replaceChildren(frame);
  }, `${url}?layers=4`);
  const frame = page.frameLocator('iframe');
  // Clicked by script, because the frame's size does not matter here.
  await frame.getByRole('button', { name: 'New Run' }).evaluate((button) => button.click());
  await frame.getByRole('button', { name: /centre lane/i }).waitFor();
}
