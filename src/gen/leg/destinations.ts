import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { LegDestination } from '@/contracts/cruise';
import { clamp, cos, sin, TAU, tan } from '@/core/dmath';
import type { CourseLine } from './lines';

const TUNING = {
  /** Ring planes as fractions of the leg (04-cruise-spec §5). */
  ringPlanes: [0.72, 0.79, 0.86, 0.92, 0.97],
  /** Largest swing of the ring S-curve at tier 1, as a fraction of the ring radius. */
  ringSwing: 0.8,
  /** Each approach uses at least this share of the swing its tier allows. */
  minSwingShare: 0.6,
  /**
   * Least height of a destination, cu. Any lower and the wisps on the true line would also fall to
   * a pilot who never steers.
   */
  minHeight: 30,
  /** Same on legs with dodge gates: the gate must leave the level line below it clear. */
  minHeightGated: 90,
};

/** One onward route out of the system the leg starts from. */
export interface Route {
  nodeId: number;
  bearing: number;
}

function approachRings(
  x: number,
  y: number,
  swing: number,
  angle: number,
  balance: BalanceConfig,
): number[] {
  const { legLengthCu: length, ringCount } = balance.cruise;
  const planes = TUNING.ringPlanes.slice(0, ringCount);
  const first = planes[0]!;
  return planes.flatMap((f) => {
    const s = swing * sin((TAU * (f - first)) / (1 - first));
    return [x * f + s * cos(angle), y * f + s * sin(angle), length * f];
  });
}

/** Destinations in the order of `routes`. Their heights alternate in sign from west to east. */
export function placeDestinations(
  rng: Rng,
  routes: readonly Route[],
  tier: number,
  gated: boolean,
  balance: BalanceConfig,
): LegDestination[] {
  const { legLengthCu, lateralSpreadCu, captureRadius, ringRadius, destYBase, destYTier } =
    balance.cruise;
  const top = destYBase + destYTier * tier;
  const bottom = Math.min(top, gated ? TUNING.minHeightGated : TUNING.minHeight);
  const firstSign = rng.chance(0.5) ? 1 : -1;
  const westToEast = [...routes].sort((a, b) => a.bearing - b.bearing || a.nodeId - b.nodeId);
  return routes.map((route) => {
    const sign = westToEast.indexOf(route) % 2 === 0 ? firstSign : -firstSign;
    const x = clamp(legLengthCu * tan(route.bearing), -lateralSpreadCu, lateralSpreadCu);
    const y = sign * rng.range(bottom, top);
    const swing = TUNING.ringSwing * ringRadius * tier * rng.range(TUNING.minSwingShare, 1);
    const rings = approachRings(x, y, swing, rng.range(0, TAU), balance);
    return { nodeId: route.nodeId, x, y, captureRadius, rings };
  });
}

/**
 * Destinations are kept within `lateralSpreadCu`, so a pilot who leaves on a very wide bearing and
 * never steers drifts a little past the level line. These are the courses such pilots really fly.
 */
export function strayLines(routes: readonly Route[], balance: BalanceConfig): CourseLine[] {
  const { legLengthCu, lateralSpreadCu } = balance.cruise;
  return routes
    .map((route, destination): CourseLine => {
      return { destination, kind: 'level', x: legLengthCu * tan(route.bearing), y: 0 };
    })
    .filter((line) => Math.abs(line.x) > lateralSpreadCu);
}
