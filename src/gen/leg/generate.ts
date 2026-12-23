import type { BalanceConfig } from '@/contracts/balance';
import type { LegSpec } from '@/contracts/cruise';
import type { GalaxyMap, MapNode } from '@/contracts/galaxy';
import { derive, makeRng } from '@/core/prng';
import { cruise } from '@/sim';
import { skyPlaceFor } from '../systems/sky';
import { buildCourse, type LegPlan } from './build';
import { fairChecks, richChecks } from './checks';
import { placeDestinations, type Route } from './destinations';
import { pacedSpeedAt } from './drift';
import { makeBackdrop } from './scenery';

const TUNING = {
  version: 1,
  retries: 24,
  /** Length of a leg straight ahead at par speed, s on the player's clock. Turns and slopes add to it. */
  seconds: 24,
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
 * attempt give the same leg. It passes `problemsOf`.
 * Only the place, tier and region of the systems matter to the course, not what they are. A lifeline that
 * changes a system changes its sky (`place`) and nothing else. Should no attempt give a full course, it
 * settles for a sparser one that is just as fair. Throws for a node without onward routes.
 */
export function generateLeg(map: GalaxyMap, fromNode: number, ctx: LegContext): LegSpec {
  const first = (ctx.attempt ?? 0) * (TUNING.retries + 1);
  for (let i = 0; i <= TUNING.retries; i++) {
    const leg = layOut(map, fromNode, ctx.balance, first + i, false);
    if (leg !== null) return leg;
  }
  const leg = layOut(map, fromNode, ctx.balance, first, true);
  if (leg === null) throw new Error(`no valid course out of node ${fromNode}`);
  return leg;
}

/** One attempt. A `relaxed` one leaves out what does not fit and is only checked for fairness. Null when the course is not up to the rules. */
export function layOut(
  map: GalaxyMap,
  fromNode: number,
  balance: BalanceConfig,
  attempt: number,
  relaxed: boolean,
): LegSpec | null {
  const { from, edges, targets } = onward(map, fromNode);
  const seed = derive(map.seed, 'leg', fromNode, attempt);
  const rng = makeRng(seed);
  const tier = meanTier(targets);
  const region = targets[0]!.region;
  const parW = map.parW[targets[0]!.layer]!;
  const { ringRadius } = balance.cruise;
  const length = TUNING.seconds * pacedSpeedAt(parW, balance);

  const routes = edges.map((edge): Route => ({ nodeId: edge.to, bearing: edge.bearing }));
  const destinations = placeDestinations(rng.fork('destinations'), routes, tier, length, balance);
  const plan: LegPlan = {
    tier,
    region,
    parW,
    length,
    bearings: edges.map((edge) => edge.bearing),
    isFirst: from.layer === 0,
  };
  const course = buildCourse(rng.fork('course'), destinations, plan, balance, relaxed);
  if (course === null) return null;

  const leg: LegSpec = {
    version: TUNING.version,
    seed,
    fromNode,
    legLy: edges[0]!.legLy,
    length,
    tauStarYears: map.tauStarYears,
    ringRadius,
    lastRingRadius: ringRadius * TUNING.lastRing,
    // The sky of every system, the same as in its own stage.
    destinations: destinations.map((d) => ({ ...d, place: skyPlaceFor(map.nodes[d.nodeId]!) })),
    hazards: course.hazards,
    pickups: course.pickups,
    landmarks: course.landmarks.map(({ kind, centre, radius, gap: { a, b, radius: width } }) => {
      const gap = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, radius: width };
      return { kind, ...centre, radius, gap };
    }),
    backdrop: {
      ...makeBackdrop(rng.fork('backdrop'), from, targets, destinations, course.landmarks, length),
      placeFrom: skyPlaceFor(from),
    },
  };
  const problems = relaxed
    ? unfair(leg, balance, tier, parW)
    : problemsOf(leg, balance, tier, parW);
  return problems.length === 0 ? leg : null;
}

const unfair = (leg: LegSpec, balance: BalanceConfig, tier: number, parW: number): string[] => [
  ...cruise.validateLeg(leg, balance, tier).map((problem) => problem.message),
  ...fairChecks(leg, balance, parW),
];

/** Everything wrong with a leg, by the general rules and by the generator's own. */
export const problemsOf = (
  leg: LegSpec,
  balance: BalanceConfig,
  tier: number,
  parW: number,
): string[] => [...unfair(leg, balance, tier, parW), ...richChecks(leg, balance, parW)];
