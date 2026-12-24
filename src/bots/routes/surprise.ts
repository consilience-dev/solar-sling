import type { Check } from './report';
import {
  bar,
  clockName,
  least,
  NO_GRAZE,
  type Pilots,
  percent,
  type Run,
  type Runs,
  secs,
} from './runs';
import { CLOCKS, type Clock, isSameOrMirror, isSameRoute, isSameTrack } from './search';

/** The bars of FB4, N2. */
const TUNING = {
  beatsObvious: 0.08,
  close: 0.03,
  contenders: 3,
  /** The steady pilot's best run on the perfect pilot's route is so much slower than their best. */
  otherWay: 0.03,
};

/** N2: whether the best way through is a surprise, judged on every run that was found, of one search or of several. */
export const surpriseChecks = (runs: Runs): Check[] => [
  ...CLOCKS.flatMap((clock) => {
    const on = `on the ${clockName[clock]}`;
    if (runs.perfect.length === 0 || runs.obvious.length === 0)
      return [answer('N2', `Is there a way through at all, ${on}?`, false, 'none was found')];
    return [
      beatsObvious(runs, clock, on),
      { ...otherWay(runs, clock, on), isHeld: clock === 'finish' },
    ];
  }),
  ...(runs.clear.perfect.length > 0
    ? CLOCKS.map((c) => ({
        ...otherWay(runs.clear, c, `on the ${clockName[c]}, ${NO_GRAZE}`),
        isHeld: false,
      }))
    : []),
  threeWays(runs),
];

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

/** The best on one clock for one pilot, and every other route within the bar of it, best first. */
interface Contest {
  who: string;
  clock: Clock;
  ways: Run[];
}

const contests = (runs: Runs): Contest[] =>
  (['perfect', 'steady'] as const).flatMap((who) =>
    runs[who].length === 0
      ? []
      : CLOCKS.map((clock) => {
          const most = least(runs[who], clock)[clock] * (1 + TUNING.close);
          const ways = routes(runs[who], clock).filter((r) => r[clock] <= most);
          return { who: `the ${who} pilot on the ${clockName[clock]}`, clock, ways };
        }),
  );

/** Every way in contention once: the four bests first, and then the others by how close they come to theirs. */
export function inContention(runs: Runs): Run[] {
  const all = contests(runs).flatMap(({ clock, ways }) =>
    ways.map((run) => ({ run, behind: run[clock] / ways[0]![clock] })),
  );
  const kept: Run[] = [];
  for (const { run } of all.sort((a, b) => a.behind - b.behind))
    if (!kept.some((k) => isSameOrMirror(k.shape, run.shape))) kept.push(run);
  return kept;
}

function threeWays(runs: Runs): Check {
  const { close, contenders } = TUNING;
  const ways = inContention(runs);
  const apart = ways.flatMap((a, i) =>
    ways.slice(i + 1).flatMap((b) => (isSameTrack(a.shape, b.shape) ? [] : [[a, b] as const])),
  )[0];
  const bests = contests(runs).map(({ who, clock, ways: [best, ...near] }) => {
    const others = near.map((r) => `${r.name}, ${percent(r[clock] / best![clock] - 1)} behind`);
    return `Best for ${who}: ${best!.name}, ${secs(best![clock])}. Within ${bar(close)} of it: ${others.join('; ') || 'nothing'}`;
  });
  return answer(
    'N2b',
    `Are there ${contenders} ways in contention: different routes, each the best or within ${bar(close)} of it for the perfect or the steady pilot on either clock? A way over the star and its mirror image under it count once, and two of them differ in where they fly and not only in speed.`,
    ways.length >= contenders && apart !== undefined,
    `${ways.length} found: ${ways.map((r) => r.name).join('; ')}. ${apart ? `These two fly elsewhere: ${apart.map((r) => r.name).join(', and ')}` : 'All of them fly in the same place'}. ${bests.join('. ')}`,
  );
}

function otherWay({ perfect, steady }: Pilots, clock: Clock, on: string): Check {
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
