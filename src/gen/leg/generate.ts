import type { BalanceConfig } from '@/contracts/balance';
import type { LegSpec } from '@/contracts/cruise';
import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import { derive, makeRng } from '@/core/prng';
import { cruise } from '@/sim';
import { buildCourse, hasGates } from './build';
import { legChecks } from './checks';
import { Course } from './course';
import { placeDestinations, type Route, strayLines } from './destinations';
import { fallbackCourse } from './fallback';
import { makeBackdrop } from './scenery';

const TUNING = {
  version: 1,
  retries: 8,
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
 * attempt give the same leg. It always passes `validateLeg` and `legChecks`.
 * Only the place, tier and region of the systems matter, not what they are, so a lifeline that changes
 * a system leaves the leg as it was. Throws for a node without onward routes, and if even the
 * hand-laid course fails the checks.
 */
export function generateLeg(map: GalaxyMap, fromNode: number, ctx: LegContext): LegSpec {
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
): LegSpec | null {
  const { from, edges, targets } = onward(map, fromNode);
  const seed = derive(map.seed, 'leg', fromNode, attempt);
  const rng = makeRng(seed);
  const tier = meanTier(targets);
  const region = targets[0]!.region;
  const parW = map.parW[targets[0]!.layer]!;
  const { legLengthCu: length, ringRadius } = balance.cruise;

  const routes = edges.map((edge): Route => ({ nodeId: edge.to, bearing: edge.bearing }));
  const gated = hasGates(tier);
  const destinations = placeDestinations(rng.fork('destinations'), routes, tier, gated, balance);
  const empty = new Course(destinations, balance, strayLines(routes, balance));
  const course = fixed
    ? fallbackCourse(empty, region, balance)
    : buildCourse(rng.fork('course'), empty, { tier, region, parW }, balance);
  if (course === null) return null;

  const leg: LegSpec = {
    version: TUNING.version,
    seed,
    fromNode,
    legLy: edges[0]!.legLy,
    length,
    tauStarYears: map.tauStarYears,
    ringRadius,
    destinations,
    hazards: course.hazards,
    pickups: course.pickups,
    backdrop: makeBackdrop(rng.fork('backdrop'), from, targets, destinations, length),
  };
  const isFine =
    legChecks(leg, balance).length === 0 && cruise.validateLeg(leg, balance, tier).length === 0;
  return isFine ? leg : null;
}
