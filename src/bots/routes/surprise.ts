import type { Check } from './report';
import { bar, clockName, least, percent, type Run, type Runs, secs } from './runs';
import { CLOCKS, type Clock, isSameRoute } from './search';

/** The bars of FB4, N2. */
const TUNING = {
  beatsObvious: 0.08,
  close: 0.03,
  closeRoutes: 3,
  /** The steady pilot's best run on the perfect pilot's route is so much slower than their best. */
  otherWay: 0.03,
};

/** N2: whether the best way through is a surprise, judged on every run that was found, of one search or of several. */
export const surpriseChecks = (runs: Runs): Check[] =>
  CLOCKS.flatMap((clock) => {
    const on = `on the ${clockName[clock]}`;
    if (runs.perfect.length === 0 || runs.obvious.length === 0)
      return [answer('N2', `Is there a way through at all, ${on}?`, false, 'none was found')];
    return [beatsObvious(runs, clock, on), closeRoutes(runs, clock, on), otherWay(runs, clock, on)];
  });

const answer = (id: string, asks: string, isGood: boolean, says: string): Check => ({
  id,
  asks,
  verdict: isGood ? 'pass' : 'fail',
  says,
});

function beatsObvious({ perfect, obvious }: Runs, clock: Clock, on: string): Check {
  const best = least(perfect, clock)[clock];
  const plain = least(obvious, clock)[clock];
  const gain = 1 - best / plain;
  return answer(
    'N2a',
    `Does the best route beat the obvious one by ${bar(TUNING.beatsObvious)}, ${on}?`,
    gain >= TUNING.beatsObvious,
    `${secs(best)} against ${secs(plain)}, ${percent(gain)} quicker`,
  );
}

/** The best run of each route, best first. */
function routes(runs: readonly Run[], clock: Clock): Run[] {
  const kept: Run[] = [];
  for (const run of [...runs].sort((a, b) => a[clock] - b[clock]))
    if (!kept.some((k) => isSameRoute(k.shape, run.shape))) kept.push(run);
  return kept;
}

function closeRoutes({ perfect }: Runs, clock: Clock, on: string): Check {
  const { close, closeRoutes: wanted } = TUNING;
  const ways = routes(perfect, clock);
  const best = ways[0]![clock];
  const near = ways.filter((r) => r[clock] <= best * (1 + close));
  const next = ways[wanted - 1];
  return answer(
    'N2b',
    `Are there ${wanted} routes within ${bar(close)} of the best, ${on}?`,
    near.length >= wanted,
    `${near.length} found${next ? `, and the third best is ${percent(next[clock] / best - 1)} behind the best` : ''}: ${near.map((r) => r.name).join('; ')}`,
  );
}

function otherWay({ perfect, steady }: Runs, clock: Clock, on: string): Check {
  const asks = `Is the perfect pilot's route at least ${bar(TUNING.otherWay)} slower for the steady pilot than their own best, ${on}?`;
  if (steady.length === 0) return answer('N2c', asks, false, 'the steady pilot never arrives');
  const first = least(perfect, clock);
  const calm = least(steady, clock);
  const same = steady.filter((r) => isSameRoute(r.shape, first.shape));
  const there = same.length > 0 ? least(same, clock) : null;
  const slower = there ? there[clock] / calm[clock] - 1 : Number.POSITIVE_INFINITY;
  const says = there
    ? `on it the steady pilot takes ${secs(there[clock])} (${there.name}), ${percent(slower)} slower`
    : 'the steady pilot never arrives every time on it';
  return answer(
    'N2c',
    asks,
    slower >= TUNING.otherWay,
    `perfect: ${first.name}. Steady: ${calm.name}, ${secs(calm[clock])}. ${says[0]!.toUpperCase()}${says.slice(1)}`,
  );
}
