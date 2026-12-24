import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { watchErrors } from '../../tools/browser.mjs';

const TIMEOUT = 90_000;
/** The files of the maps, as the build names them after their source. */
const MAPS = [
  ...['corner', 'course', 'flank', 'glide', 'lighthouse'],
  ...['open-space', 'pair', 'rings', 'row', 'straight'],
];
/** The numbered courses in order, up to the first that needs a file that is refused once below. */
const COURSES = ['rings', 'straight', 'rings', 'rings', 'course', 'rings', 'rings', 'corner'];
const CORNER = COURSES.length;
/** `Next track` leads from the first system to the second, and from there to the numbered courses. */
const PAIR = -5;
const WAY = [[PAIR, 'pair'], ...COURSES.slice(0, -1).map((file, i) => [i + 1, file])];

const nameOf = (path) => /^([a-z-]+?)-[\w-]{8}\.js$/.exec(path.split('/').at(-1))?.[1];

/** The page opens with its own map only, fetches another when it is picked, and says so when it does not arrive. */
export async function fetchesWhenPicked(browser, url) {
  const built = new Set(readdirSync('dist/assets').map(nameOf));
  // Without this the test would pass once a map were built into the page itself.
  for (const map of MAPS) assert.ok(built.has(map), `${map} has no file of its own`);

  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  page.setDefaultTimeout(TIMEOUT);
  const errors = watchErrors(page);
  const fetched = new Set();
  page.on('request', (r) => {
    const name = nameOf(r.url());
    if (MAPS.includes(name)) fetched.add(name);
  });
  const since = () => {
    const names = [...fetched].sort();
    fetched.clear();
    return names;
  };
  const frame = () => page.evaluate(() => window.__proto.advance(1 / 60));
  /** Goes to the next course as a player does, and waits until it is there. */
  const next = async (course) => {
    await page.keyboard.press('KeyN');
    await page.waitForFunction((course) => {
      window.__proto.advance(1 / 60, 1 / 60, 1e9);
      return window.__proto.brief().course === course;
    }, course);
  };

  await page.goto(`${url}#manual`);
  await page.waitForFunction(() => window.__proto !== undefined);
  assert.deepEqual(since(), ['lighthouse'], 'the page opens with one map');
  const here = new Set();
  for (const [course, file] of WAY) {
    await next(course);
    assert.deepEqual(
      since(),
      here.has(file) ? [] : [file],
      `course ${course} fetches its map alone`,
    );
    here.add(file);
  }
  assert.deepEqual(errors, []);

  await page.route('**/corner-*.js', (route) => route.abort());
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => {
    window.__proto.advance(1 / 60, 1 / 60, 1e9);
    return document.body.textContent.includes('Could not load that course');
  });
  await frame();
  await page.screenshot({ path: 'out/e2e/race-450-not-here.png' });
  const { course } = await page.evaluate(() => window.__proto.brief());
  assert.equal(course, CORNER - 1, 'the flight goes on where it was');
  await page.unroute('**/corner-*.js');
  await next(CORNER);
  assert.deepEqual(since(), ['corner'], 'it can be tried again');
  await page.close();
}
