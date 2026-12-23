import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { LegDestination } from '@/contracts/cruise';
import { clamp, cos, sin, TAU, tan } from '@/core/dmath';

const TUNING = {
  /**
   * Destinations lie this much further apart than the exit bearings alone would put them, so that the routes
   * open up to the whole width of the leg. The ship still leaves on the side of its target.
   */
  spread: 1.6,
  /** Ring planes as fractions of the leg, for the ring counts in use. */
  ringPlanes: { 3: [0.76, 0.86, 0.96] } as Record<number, readonly number[]>,
  /** Planes for any other count (04-cruise-spec §5). */
  manyPlanes: [0.72, 0.79, 0.86, 0.92, 0.97],
  /** Largest swing of the ring S-curve at tier 1, as a fraction of the ring radius. */
  ringSwing: 0.8,
  /** Each approach uses at least this share of the swing its tier allows. */
  minSwingShare: 0.6,
  /** Least share of the greatest height, so that neighbours never line up. */
  minHeight: 0.4,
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
  const planes = TUNING.ringPlanes[ringCount] ?? TUNING.manyPlanes.slice(0, ringCount);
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
  balance: BalanceConfig,
): LegDestination[] {
  const { legLengthCu, lateralSpreadCu, captureRadius, ringRadius, destYBase, destYTier } =
    balance.cruise;
  const top = destYBase + destYTier * tier;
  const firstSign = rng.chance(0.5) ? 1 : -1;
  const westToEast = [...routes].sort((a, b) => a.bearing - b.bearing || a.nodeId - b.nodeId);
  return routes.map((route) => {
    const sign = westToEast.indexOf(route) % 2 === 0 ? firstSign : -firstSign;
    const straight = legLengthCu * tan(route.bearing);
    const x = clamp(straight * TUNING.spread, -lateralSpreadCu, lateralSpreadCu);
    const y = sign * top * rng.range(TUNING.minHeight, 1);
    const swing = TUNING.ringSwing * ringRadius * tier * rng.range(TUNING.minSwingShare, 1);
    const rings = approachRings(x, y, swing, rng.range(0, TAU), balance);
    return { nodeId: route.nodeId, x, y, captureRadius, rings };
  });
}
