import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'out/e2e';
const TICKS_PER_CALL = 600;
const MAX_CALLS = 120;

/** Leaving a page cancels the fonts it is still loading, and the browser reports those as failed requests. */
export const fontsLoaded = (page) => page.evaluate(() => document.fonts.ready.then(() => {}));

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

/** Plays the shortest run of the earlier game (`url` ends in ?classic) from the title to the end card and saves a picture of each kind of screen. */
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

  await fontsLoaded(page);
  await page.goto(`${url}&layers=4`);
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

  await playByHand(page, url);
  await continueAfterReload(page);
}

/** The same start again with a real mouse and keyboard and the real clock. */
async function playByHand(page, url) {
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
  await startByHand(page, url);
  const before = await page.evaluate(() => window.__sling.state());
  await page.keyboard.down('KeyD');
  // Counted in game time: without a GPU a single frame can take longer than any fixed wait. The count
  // starts once the key is down, because on a slow machine the game flies on while the press is on its way.
  const pressed = await page.evaluate(() => window.__sling.state().transit.t);
  await page.waitForFunction((from) => window.__sling.state().transit.t > from + 0.2, pressed);
  await page.keyboard.up('KeyD');
  const after = await page.evaluate(() => window.__sling.state());
  assert.ok(after.transit.x > before.transit.x, 'D steers to the right');
  // A slow machine holds D for so long that the ship misses the first world, so the guide gets its own start.
  await page.evaluate(() => localStorage.clear());
  await fontsLoaded(page);
  await page.goto(url);
  await changeAKey(page);
  await startByHand(page, url);
  await followTheGuide(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  const held = await page.evaluate(() => window.__sling.state().transit.t);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__sling.state().transit.t), held, 'Escape pauses');
}

/** A new player's first start, as far as the first moment of play. */
async function startByHand(page, url) {
  // From here on the real galaxy, whose home system is the one the lesson is made for.
  await fontsLoaded(page);
  await page.goto(url);
  await page.waitForFunction(() => window.__sling?.ready === true);
  await page.getByRole('button', { name: /new run/i }).click();
  // Small, so that software rendering keeps up with the clock.
  await page.setViewportSize({ width: 800, height: 450 });
  // The goal card ignores a press that comes too soon after it.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  // A new player enters through the centre lane without being asked.
  await page.waitForFunction(() => window.__sling.state().transit?.t > 0.1);
}

/** Puts holding on to a world on J, which has to last until the next visit. */
async function changeAKey(page) {
  await page.waitForFunction(() => window.__sling?.ready === true);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Change controls' }).click();
  await page.getByRole('button', { name: 'Hold on: Space. Change it' }).click();
  await page.keyboard.press('KeyJ');
  await page.getByRole('button', { name: 'Hold on: J. Change it' }).waitFor();
}

/** The first three stops of the guide, answered as a new player would. */
async function followTheGuide(page) {
  const transit = () => page.evaluate(() => window.__sling.state().transit);
  const stop = (text) => page.locator('.stop-card').getByText(text).waitFor({ timeout: 60_000 });
  await stop('Hold to grab');
  const { t } = await transit();
  // Longer than the moment in which a press does not count yet.
  await page.waitForTimeout(600);
  assert.equal((await transit()).t, t, 'the game stands still while the guide points');
  const asks = (await page.locator('.stop-do').textContent()).trim();
  assert.equal(asks, 'Hold J or Left mouse', 'the guide names the key the player chose');
  await page.keyboard.down('KeyJ');
  await page.waitForFunction(() => window.__sling.state().transit.mode === 1);
  await stop('The arrow is green');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyJ');
  await stop('This is the goal');
  const { t: read } = await transit();
  // A press right after the text appears does not count, and on a slow machine that moment is long.
  while ((await transit()).t === read) {
    await page.waitForTimeout(600);
    await page.keyboard.press('Enter');
  }
}

/** Reloads in mid-flight: the run must still be there, for the price of a tow. */
async function continueAfterReload(page) {
  const run = () => page.evaluate(() => window.__sling.state().run);
  const before = await run();
  await fontsLoaded(page);
  await page.reload();
  await page.waitForFunction(() => window.__sling?.ready === true);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForFunction(() => window.__sling.mode() === 'transit');
  const after = await run();
  assert.deepEqual(after.config, before.config);
  assert.equal(after.res.hull, before.res.hull - 1, 'leaving in mid-flight costs a tow');
}

/** The game is published inside a sandboxed frame that may not submit forms. */
export async function startInSandbox(page, url) {
  await fontsLoaded(page);
  await page.goto(url);
  await page.evaluate((src) => {
    // Without what the earlier run saved, so this is a new player again.
    localStorage.clear();
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.src = src;
    document.body.replaceChildren(frame);
  }, url);
  const frame = page.frameLocator('iframe');
  // Clicked by script, because the frame's size does not matter here.
  await frame.getByRole('button', { name: 'New Run' }).evaluate((button) => button.click());
  // The goal card ignores a press that comes too soon after it.
  await page.waitForTimeout(500);
  await frame.getByRole('button', { name: 'Go', exact: true }).evaluate((b) => b.click());
  await frame.getByText(/skip/i).first().waitFor();
}
