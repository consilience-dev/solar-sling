/**
 * Flies searching pilots through an open map and reports how many good ways there are and how obvious the best one is.
 *
 *   npm run route-report -- lighthouse [--out out/routes] [--no-boosts] [--hands 4] [--seed 1]
 *
 * Writes <track>-v<version>.md and .svg. It takes three minutes on four cores. The same map gives the same report,
 * whatever the number of hands. Another seed searches anew, and shows how sure a close call is.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { drawMap, writeReport } from '../src/bots/routes/draw';
import { makeReport } from '../src/bots/routes/report';
import { FULL } from '../src/bots/routes/search';
import { placeOf, SHIP, WITHOUT_BOOSTS } from '../src/bots/routes/track';
import { momentum } from '../src/sim';
import { hireCrew } from './route-crew';
import { TRACKS, trackOf } from './route-tracks';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', default: 'out/routes' },
    'no-boosts': { type: 'boolean', default: false },
    seed: { type: 'string', default: String(FULL.seed) },
    hands: { type: 'string', default: String(cpus().length) },
  },
});
const [id] = positionals;
if (!id || !TRACKS[id]) {
  console.error(`usage: npm run route-report -- <${Object.keys(TRACKS).join(' | ')}>`);
  process.exit(1);
}

const hasBoosts = !values['no-boosts'];
const place = placeOf(trackOf(id), hasBoosts ? SHIP : WITHOUT_BOOSTS);
const { crew, dismiss } = hireCrew({ track: id, hasBoosts }, Number(values.hands));
const began = Date.now();
const report = await makeReport(place, crew, { ...FULL, seed: Number(values.seed) }, (what) =>
  console.log(`${((Date.now() - began) / 1000).toFixed(0)} s  ${what}`),
);
dismiss();

const name = `${id}-v${place.track.version}${hasBoosts ? '' : '-no-boosts'}`;
mkdirSync(values.out, { recursive: true });
const svg = drawMap(report);
writeFileSync(join(values.out, `${name}.svg`), svg);
writeFileSync(
  join(values.out, `${name}.md`),
  writeReport(report, `${name}.svg`, momentum.RULES_VERSION),
);
for (const c of report.checks)
  console.log(`${c.verdict.padEnd(12)} ${c.id}  ${c.asks}\n             ${c.says}`);
console.log(`${join(values.out, name)}.md, ${((Date.now() - began) / 1000).toFixed(0)} s`);
