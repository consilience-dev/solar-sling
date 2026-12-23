import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { errorsInFrame, watchErrors } from '../../tools/browser.mjs';
import { fontsLoaded } from './run.mjs';

const OUT = 'out/e2e';
/** Longer than any flight of the careful pilot, s. */
const LONGEST_FLIGHT = 120;
const BITE = 5;

/** The headline and Fly again, on the card at the end. */
const RESULT_PARTS = ['.race-result h2', '.race-result .ui-btn--primary'];

const TIMEOUT = 90_000;

/** A card opens at its headline with its main button in sight, however small the window is. */
async function cardFits(page, card, parts) {
  const cut = await page.evaluate(
    ([card, parts]) => {
      const frame = document.querySelector(card).getBoundingClientRect();
      return parts.filter((name) => {
        const { top, bottom, height } = document.querySelector(name).getBoundingClientRect();
        const isIn = top >= Math.max(0, frame.top) && bottom <= Math.min(innerHeight, frame.bottom);
        return height === 0 || !isIn;
      });
    },
    [card, parts],
  );
  assert.deepEqual(cut, [], `cut off on ${card}`);
}

/** The front door: the race opens, a pilot flies the first course to its end, and the result shows. */
export async function flyRace(browser, url, viewport) {
  mkdirSync(OUT, { recursive: true });
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(TIMEOUT);
  const errors = watchErrors(page);
  await page.goto(`${url}#manual`);
  await page.waitForFunction(() => window.__proto !== undefined);
  assert.equal(await page.locator('#view canvas').count(), 1, 'the race draws nothing');
  assert.equal(await page.locator('a').count(), 0, 'the race links nowhere');
  await page.locator('.card button.go').waitFor();
  await fontsLoaded(page);
  await cardFits(page, '.card', ['.card h1', '.card button.go']);
  await page.screenshot({ path: join(OUT, `race-${viewport.height}-start.png`) });
  await page.locator('.card button.go').click();
  const outcome = await page.evaluate(
    ([limit, bite]) => {
      window.__proto.pilot('careful');
      for (let t = 0; t < limit && window.__proto.report().outcome === 'flying'; t += bite) {
        window.__proto.advance(bite, 1 / 60, 1e9);
      }
      const { outcome } = window.__proto.report();
      window.__proto.advance(1, 1 / 60, 1e9);
      return outcome;
    },
    [LONGEST_FLIGHT, BITE],
  );
  assert.equal(outcome, 'arrived');
  assert.equal(await page.evaluate(() => window.__proto.brief().cardUp), true, 'no result card');
  await page.screenshot({
    path: join(OUT, `race-${viewport.height}-result.png`),
    animations: 'disabled',
  });
  await cardFits(page, '.race-result', RESULT_PARTS);
  await fontsLoaded(page);
  assert.deepEqual(errors, []);
  await page.close();
}

/** The race starts by hand, with its own clock, inside the sandboxed frame it is published in. */
export async function raceInSandbox(browser, url) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  page.setDefaultTimeout(TIMEOUT);
  const errors = watchErrors(page);
  await page.goto(url);
  await page.locator('.card button.go').waitFor();
  await fontsLoaded(page);
  await page.evaluate((src) => {
    localStorage.clear();
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
    frame.src = src;
    document.body.replaceChildren(frame);
  }, url);
  const go = page.frameLocator('iframe').locator('.card button.go');
  await go.click();
  await go.waitFor({ state: 'hidden' });
  assert.deepEqual(errorsInFrame(errors), []);
  await page.close();
}

/** A file that does not arrive must not leave a black page. */
export async function saysWhenItFails(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(TIMEOUT);
  await page.route('**/main-*.js', (route) => route.abort());
  await page.goto(url);
  await page.getByText('Reload the page').waitFor();
  await page.close();
}
