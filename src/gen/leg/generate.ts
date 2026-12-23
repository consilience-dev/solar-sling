import type { BalanceConfig } from '@/contracts/balance';
import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import { derive, makeRng } from '@/core/prng';
import { cruise } from '@/sim';
import { buildCourse, type LegPlan } from './build';
import { legChecks } from './checks';
import type { CourseLeg } from './contract';
import { placeDestinations, type Route } from './destinations';
import { fallbackCourse } from './fallback';
import { makeBackdrop } from './scenery';

const TUNING = {
  version: 1,
  retries: 8,
  /** The last ring of an approach is tighter than the others, as a share of their radius. */
  lastRing: 0.72,
};

export interface LegContext {
  balance: BalanceConfig;
  /** First attempt number. A different one gives a different course for the same node. */
  attempt?: number;
}

function onward(map: GalaxyMap, fromNode: number) {
  const from = map.nodes[fromNode];
  const edges = map.edges.filter((edge) => edge.from === fromNode);
  if (!from || edges.length === 0) throw new Error(`node ${fromNode} has no onward route`);
  return { from, edges, targets: edges.map((edge) => map.nodes[edge.to]!) };
}

const meanTier = (targets: readonly MapNode[]): number =>
  targets.reduce((sum, node) => sum + node.tier, 0) / targets.length;

/** Difficulty of the leg out of `fromNode`: the mean of the systems it leads to. For `validateLeg`. */
export const legTier = (map: GalaxyMap, fromNode: number): number =>
  meanTier(onward(map, fromNode).targets);

/**
 * The course flown from `fromNode` to any of its onward systems. Pure: the same map, node and
 * attempt give the same leg. It always passes `problemsOf`.
 * Only the place, tier and region of the systems matter, not what they are, so a lifeline that changes
 * a system leaves the leg as it was. Throws for a node without onward routes, and if even the
 * hand-laid course fails the checks.
 */
export function generateLeg(map: GalaxyMap, fromNode: number, ctx: LegContext): CourseLeg {
  const first = ctx.attempt ?? 0;
  for (let i = 0; i <= TUNING.retries; i++) {
    const leg = layOut(map, fromNode, ctx.balance, first + i, false);
    if (leg !== null) return leg;
  }
  const leg = layOut(map, fromNode, ctx.balance, first, true);
  if (leg === null) throw new Error(`no valid course out of node ${fromNode}`);
  return leg;
}

/** One attempt. `fixed` uses the hand-laid course. Null when the course is not up to the rules. */
export function layOut(
  map: GalaxyMap,
  fromNode: number,
  balance: BalanceConfig,
  attempt: number,
  fixed: boolean,
): CourseLeg | null {
  const { from, edges, targets } = onward(map, fromNode);
  const seed = derive(map.seed, 'leg', fromNode, attempt);
  const rng = makeRng(seed);
  const tier = meanTier(targets);
  const region = targets[0]!.region;
  const parW = map.parW[targets[0]!.layer]!;
  const { legLengthCu: length, ringRadius } = balance.cruise;

  const routes = edges.map((edge): Route => ({ nodeId: edge.to, bearing: edge.bearing }));
  const destinations = placeDestinations(rng.fork('destinations'), routes, tier, balance);
  const plan: LegPlan = { tier, region, parW };
  const course = fixed
    ? fallbackCourse(destinations, plan, balance)
    : buildCourse(rng.fork('course'), destinations, plan, balance);
  if (course === null) return null;

  const leg: CourseLeg = {
    version: TUNING.version,
    seed,
    fromNode,
    legLy: edges[0]!.legLy,
    length,
    tauStarYears: map.tauStarYears,
    ringRadius,
    lastRingRadius: ringRadius * TUNING.lastRing,
    destinations,
    hazards: course.hazards,
    pickups: course.pickups,
    landmarks: course.landmarks.map(({ kind, centre, radius, gap: { a, b, radius: width } }) => {
      const gap = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, radius: width };
      return { kind, ...centre, radius, gap };
    }),
    backdrop: makeBackdrop(
      rng.fork('backdrop'),
      from,
      targets,
      destinations,
      course.landmarks,
      length,
    ),
  };
  return problemsOf(leg, balance, tier, parW).length === 0 ? leg : null;
}

/** Everything wrong with a leg, by the general rules and by the generator's own. */
export function problemsOf(
  leg: CourseLeg,
  balance: BalanceConfig,
  tier: number,
  parW: number,
): string[] {
  const general = cruise
    .validateLeg(leg, balance, tier)
    // Withdrawn after the first playtest: direct routes may cross hazard fields, gaps are the promise now.
    .filter((problem) => (problem.code as string) !== 'cleanLine')
    .map((problem) => problem.message);
  return [...general, ...legChecks(leg, balance, parW)];
}
