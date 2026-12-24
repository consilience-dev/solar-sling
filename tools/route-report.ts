/**
 * Flies searching pilots through an open map and reports how many good ways there are and how obvious the best one is.
 *
 *   npm run route-report -- lighthouse [--out out/routes] [--boosts] [--no-mark | --ring 600,700]
 *     [--quick] [--seeds 3] [--seed 1] [--hands 4]
 *
 * Writes <track>-v<version>.md and .svg, and a .json with the plan of every route in the tables, to fly it again. It takes some minutes on four cores. The same map gives the same report,
 * whatever the number of hands. The ship arrives without boosts, unless `--boosts` gives it three.
 * Where the map lets a pilot choose the place to arrive, the search chooses it too; with `--no-mark` every flight begins
 * where the map does, and with `--ring` nobody arrives nearer to the line through the star or farther from it than so
 * many cu. `--quick` looks less
 * closely, for somebody who tunes a map. Another `--seed` searches anew, and `--seeds 6` does so six times and also
 * writes a ruling: which checks pass in most of the searches.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { drawMap, writeReport, writeRuling } from '../src/bots/routes/draw';
import { makeReport, type Report } from '../src/bots/routes/report';
import { FULL, flyGrid, QUICK } from '../src/bots/routes/search';
import { placeOf, SHIP, WITHOUT_BOOSTS, withRing } from '../src/bots/routes/track';
import { momentum } from '../src/sim';
import { hireCrew } from './route-crew';
import { TRACKS, trackOf } from './route-tracks';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: 'out/routes' },
    boosts: { type: 'boolean', default: false },
    'no-mark': { type: 'boolean', default: false },
    ring: { type: 'string' },
    quick: { type: 'boolean', default: false },
    seeds: { type: 'string', default: '1' },
    seed: { type: 'string', default: String(FULL.seed) },
    hands: { type: 'string', default: String(cpus().length) },
  },
});
const [id] = positionals;
if (!id || !TRACKS[id]) {
  console.error(`usage: npm run route-report -- <${Object.keys(TRACKS).join(' | ')}>`);
  process.exit(1);
}

/** So far apart are the seeds of several searches, more than one search uses up. */
const APART = 1000;
const hasBoosts = values.boosts;
const { arrival: disc, ...track } = trackOf(id);
const [least, most] = (values.ring ?? '').split(',').map(Number);
if (values.ring && !(disc && least! >= 0 && most! > least!)) {
  console.error('--ring needs a map with a disc to arrive on, and two numbers, such as 600,700');
  process.exit(1);
}
const mayChoose = disc && !values['no-mark'];
const arrival = mayChoose ? (values.ring ? withRing(disc, least!, most!) : disc) : null;
const place = placeOf(
  { ...track, arrival: arrival ?? undefined },
  hasBoosts ? SHIP : WITHOUT_BOOSTS,
);
const { crew, dismiss } = hireCrew({ track: id, hasBoosts, arrival }, Number(values.hands));
const began = Date.now();
const passed = (): string => `${((Date.now() - began) / 1000).toFixed(0)} s`;
const seeds = Array.from(
  { length: Number(values.seeds) },
  (_, i) => Number(values.seed) + i * APART,
);
const name = `${id}-v${place.track.version}${hasBoosts ? '-boosts' : ''}${disc && !arrival ? '-no-mark' : ''}${arrival && values.ring ? '-ring' : ''}${values.quick ? '-quick' : ''}`;
mkdirSync(values.out, { recursive: true });

const reports: Report[] = [];
const grid = await flyGrid(place, crew, values.quick ? QUICK : FULL);
for (const [i, seed] of seeds.entries()) {
  const effort = { ...(values.quick ? QUICK : FULL), seed };
  const tell = (what: string): void => console.log(`${passed()}  ${what}`);
  const report = await makeReport(place, crew, effort, tell, grid);
  reports.push(report);
  const file = i === 0 ? name : `${name}-seed-${i + 1}`;
  writeFileSync(join(values.out, `${file}.svg`), drawMap(report));
  writeFileSync(
    join(values.out, `${file}.md`),
    writeReport(report, `${file}.svg`, momentum.RULES_VERSION),
  );
  const { runs, perfect, steady, twice } = report;
  const rows = [...perfect, ...steady, ...twice.map((t) => t.row)];
  const plans = rows.map(({ letter, tried }) => ({ letter, plan: tried.plan }));
  for (const { radii, tried } of report.rungs)
    if (tried) plans.push({ letter: `D${radii ?? ''}`, plan: tried.plan });
  writeFileSync(
    join(values.out, `${file}.json`),
    JSON.stringify({ seed, arrival, plans, runs }, null, 1),
  );
  for (const c of report.checks)
    console.log(`${c.verdict.padEnd(12)} ${c.id}  ${c.asks}\n             ${c.says}`);
  console.log(`${join(values.out, file)}.md, ${passed()}`);
}
dismiss();
if (reports.length > 1)
  writeFileSync(join(values.out, `${name}-ruling.md`), writeRuling(reports, seeds));
