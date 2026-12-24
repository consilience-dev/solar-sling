/** npm run e2e: boots the built game headless and checks the test hooks and the console. */
import assert from 'node:assert/strict';
import { fetchesWhenPicked } from '../tests/e2e/pieces.mjs';
import { flyRace, raceInSandbox, saysWhenItFails } from '../tests/e2e/race.mjs';
import { playRun, startInSandbox } from '../tests/e2e/run.mjs';
import { buildAndServe, errorsInFrame, launch, watchErrors } from './browser.mjs';

const server = await buildAndServe();
const browser = await launch();
try {
  await flyRace(browser, server.url, { width: 1280, height: 720 });
  await flyRace(browser, server.url, { width: 1280, height: 600 });
  await flyRace(browser, server.url, { width: 800, height: 450 });
  await raceInSandbox(browser, server.url);
  await saysWhenItFails(browser, server.url);
  await fetchesWhenPicked(browser, server.url);
  // The earlier game is kept, so it stays tested.
  const classic = `${server.url}?classic`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // Without a GPU the first picture of a place takes 8 s, and three times that on a busy CI machine.
  page.setDefaultTimeout(90_000);
  const errors = watchErrors(page);
  await page.goto(classic);
  await page.waitForFunction(() => window.__sling?.ready === true, null, { timeout: 30_000 });
  const hooks = await page.evaluate(() => {
    window.__sling.step(1);
    window.__sling.getState();
    window.__sling.resume();
    return ['step', 'setInput', 'getState', 'loadShot', 'dmathHashes'].filter(
      (k) => typeof window.__sling[k] !== 'function',
    );
  });
  assert.deepEqual(hooks, [], 'missing test hooks');
  const { got, want } = await page.evaluate(() => window.__sling.dmathHashes());
  assert.ok(Object.keys(want).length > 0, 'no dmath hashes to compare');
  assert.deepEqual(got, want, 'core/dmath gives different bits in this browser');
  await playRun(page, classic);
  assert.deepEqual(errors, []);
  await startInSandbox(page, classic);
  assert.deepEqual(errorsInFrame(errors), []);
  console.log('e2e: ok');
} finally {
  await browser.close();
  await server.close();
}
process.exit();
