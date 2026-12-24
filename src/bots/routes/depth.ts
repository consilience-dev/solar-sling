import { length, times } from './maths';
import { type Plan, routePilot } from './pilot';
import { type Watched, watch } from './quiet';
import type { Check } from './report';
import { bar, percent, secs } from './runs';
import {
  type Crew,
  depthOf,
  type Effort,
  inBatches,
  type Job,
  routesOf,
  score,
  spareOf,
  type Tried,
} from './search';
import type { Place } from './track';

/** The depth ladder of FB4, Z23: what it is worth on the ship's clock to fly deep into the light of a star. */
const TUNING = {
  /** Roads that never come nearer to the middle of the star than so many of its radii, from the deepest. */
  rungs: [1.1, 1.3, 1.7, 2.5, 3.5],
  /** The best road beats the one outside this rung by this share of the leg. */
  far: 2.5,
  beatsFar: 0.08,
  /** Each step in depth is worth this share of the leg. */
  step: 0.03,
  /** So long at most do the hands rest once the gate is open, s. */
  idle: 3,
  /** A deep plan is lifted to so far over a rung, cu. */
  over: 30,
  /** Of the climbs of a search so large a share for every rung. */
  share: 0.4,
};

/** The best leg of all, or outside so many radii of the star. */
export interface Rung {
  radii: number | null;
  tried: Tried | null;
  /** The longest time that the hands rest after the gate has opened, s. */
  idle: number;
  /** What the hands do in the strongest light of the run, s. */
  inLight: Watched['inLight'];
}

/**
 * The best road on the ship's clock for a ship that keeps so far from the star, for each distance. `all` is
 * everything that was flown for it, and what was known before.
 */
export async function depthLadder(
  place: Place,
  crew: Crew,
  effort: Effort,
  known: readonly Tried[],
): Promise<{ rungs: Rung[]; all: Tried[] }> {
  const { radius } = place.stars[place.charging]!;
  const heights = TUNING.rungs.map((r) => (r - 1) * radius);
  const count = (of: number): number => Math.max(1, Math.ceil(of * TUNING.share));
  const best = routesOf(known, 'ship').slice(0, count(effort.climbs));
  const climbs = (from: Tried[], above: number, tries: number, seed: number): Job[] =>
    from.map(({ plan }, i) => ({
      kind: 'climb',
      plan,
      clock: 'ship',
      tries,
      seed: seed + i,
      who: 'perfect',
      isBound: false,
      above,
    }));
  // The best of all, pushed out to each rung, and the best of what was out there anyway.
  const lifted = (
    await crew(
      inBatches(
        heights.flatMap((h) => best.map(({ plan }) => lift(place, plan, radius + h + TUNING.over))),
        (plans) => ({ kind: 'try', plans }),
      ),
    )
  ).flat();
  let all = [...known, ...lifted];
  const outside = (h: number): Tried[] =>
    routesOf(
      all.filter((t) => depthOf(t) >= h && spareOf(t) >= 0),
      'ship',
    );
  for (const [starts, tries] of [
    [effort.climbs, effort.tries],
    [effort.finals, effort.finalTries],
    [effort.leaders, effort.finalTries],
  ] as const) {
    const jobs = heights.flatMap((h, i) =>
      climbs(outside(h).slice(0, count(starts)), h, tries, effort.seed + starts * (i + 1)),
    );
    all = [...all, ...(await crew(jobs)).flat()];
  }
  const rung = (radii: number | null, [tried]: Tried[]): Rung => {
    if (!tried)
      return { radii, tried: null, idle: 0, inLight: { engine: 0, brake: 0, sling: 0, coast: 0 } };
    const { plan } = tried;
    const { idle, inLight } = watch(place, routePilot(place, plan), undefined, plan.mark);
    return { radii, tried, idle, inLight };
  };
  return {
    rungs: [
      rung(null, routesOf(all, 'ship')),
      ...TUNING.rungs.map((r, i) => rung(r, outside(heights[i]!))),
    ],
    all,
  };
}

/** The same plan with its arc round the charging star no nearer to the middle than so many cu. */
function lift(place: Place, plan: Plan, least: number): Plan {
  const out = (at: Plan['first']): Plan['first'] => times(at, Math.max(1, least / length(at)));
  const isThere = plan.star === place.charging;
  const { second } = plan;
  return {
    ...plan,
    first: isThere ? out(plan.first) : plan.first,
    last: isThere ? out(plan.last) : plan.last,
    second:
      second && second.star === place.charging
        ? { ...second, first: out(second.first), last: out(second.last) }
        : second,
  };
}

const nameOf = ({ radii }: Rung): string =>
  radii === null ? 'the best' : `outside ${radii} radii`;
const legOf = ({ tried }: Rung): number =>
  tried ? score('ship', tried) : Number.POSITIVE_INFINITY;

/** How much shorter a leg is than another, as a share of the longer one. Where nobody arrives from farther out, depth is everything. */
const gain = (deep: Rung, far: Rung): number => (far.tried ? 1 - legOf(deep) / legOf(far) : 1);

export function depthChecks(rungs: readonly Rung[]): Check[] {
  const T = TUNING;
  const [best, ...steps] = rungs as [Rung, ...Rung[]];
  const verdict = (isGood: boolean): Check['verdict'] => (isGood ? 'pass' : 'fail');
  const far = steps.find((r) => r.radii === T.far)!;
  const gains = steps.slice(1).map((r, i) => ({ deep: steps[i]!, far: r, by: gain(steps[i]!, r) }));
  const flown = rungs.filter((r) => r.tried);
  return [
    {
      id: 'C5a',
      asks: `On the ship's clock, does the best road beat the best one outside ${T.far} radii of the star by ${bar(T.beatsFar)}?`,
      verdict: verdict(gain(best, far) >= T.beatsFar),
      says: far.tried
        ? `${secs(legOf(best))} against ${secs(legOf(far))}, ${percent(gain(best, far))} shorter`
        : 'no road out there arrives',
    },
    {
      id: 'C5b',
      asks: `Is each step in depth, ${T.rungs.join(', ')} radii, worth ${bar(T.step)} of the leg?`,
      verdict: verdict(gains.every((g) => g.by >= T.step)),
      says: gains
        .map((g) =>
          g.far.tried
            ? `from ${g.far.radii} in to ${g.deep.radii}: ${percent(g.by)}`
            : `none arrives outside ${g.far.radii}`,
        )
        .join(', '),
    },
    {
      id: 'C5c',
      asks: `Do the hands never rest for more than ${T.idle} s on these roads once the gate is open?`,
      verdict: verdict(flown.every((r) => r.idle <= T.idle)),
      says: flown.map((r) => `${nameOf(r)}: ${secs(r.idle)}`).join(', '),
    },
  ];
}

/** What kind of a line it is: what the hands do for the longest time in the strongest light of the run, and how long each. */
export function kindOf({ engine, brake, sling, coast }: Watched['inLight']): string {
  const kinds: [string, number][] = [
    ['engine', engine],
    ['braking', brake],
    ['on the sling', sling],
    ['coasting', coast],
  ];
  const [[most, longest]] = [...kinds].sort(([, a], [, b]) => b - a) as [[string, number]];
  if (longest === 0) return 'never in the light';
  return `${most} (${kinds.map(([kind, seconds]) => `${secs(seconds)} ${kind}`).join(', ')})`;
}

/** A table of the ladder. The gate's time, and how long the ship flies on once the gate is open. */
export function ladderText(rungs: readonly Rung[]): string {
  const rows = rungs.flatMap((r) => {
    if (!r.tried) return [`| ${nameOf(r)} | none arrives | | | | | | |`];
    const [f] = r.tried.flights;
    const { seconds, charge, opened } = f!;
    const behind = percent(legOf(r) / legOf(rungs[0]!) - 1);
    return [
      `| ${nameOf(r)} | ${secs(legOf(r))} | ${behind} | ${charge.toFixed(2)} | ${secs(seconds)} | ${secs(seconds - opened)} | ${secs(r.idle)} | ${kindOf(r.inLight)} |`,
    ];
  });
  return `| Road | Leg | Longer | Charge | At the gate | From the gate's opening to there | The hands rest | In its strongest light |\n|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`;
}
