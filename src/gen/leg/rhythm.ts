import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, CruisePickup, LegDestination } from '@/contracts/cruise';
import { hypot } from '@/core/dmath';
import { meetTimeOf, pacedSpeedAt, positionAt } from './drift';

const TUNING = {
  /** A pad, rock or flyby ring at most this far from a direct route is something to do on it, cu. */
  reach: { pickup: 220, hazard: 130 },
};

/** Longest stretch of a direct route without anything to do, s on the player's clock at par speed. */
export const MAX_QUIET = 1.9;

export interface Quiet {
  seconds: number;
  /** Planes where the stretch begins and ends. */
  from: number;
  to: number;
}

/** The longest stretch on the way to `destination` without a pad, ring, flyby or rock beside the route. */
export function longestQuiet(
  destination: LegDestination,
  course: { hazards: readonly CruiseHazard[]; pickups: readonly CruisePickup[] },
  parW: number,
  length: number,
  balance: BalanceConfig,
): Quiet {
  const { x, y, rings } = destination;
  const { reach } = TUNING;
  // Routes run a little sideways too, so they take longer than their length ahead.
  const slope = Math.sqrt(1 + (x * x + y * y) / (length * length));
  const offRoute = (p: { x: number; y: number; z: number }) =>
    hypot(p.x - (x * p.z) / length, p.y - (y * p.z) / length);
  const beats = [length];
  for (let k = 2; k < rings.length; k += 3) beats.push(rings[k]!);
  for (const p of course.pickups) if (offRoute(p) < reach.pickup) beats.push(p.z);
  for (const h of course.hazards) {
    const p = positionAt(h, meetTimeOf(h, parW, balance, slope));
    const edge = h.kind === 'rogue' ? h.flybyRadius : h.radius;
    if (offRoute(p) - edge < reach.hazard) beats.push(p.z);
  }
  beats.sort((a, b) => a - b);
  const speed = pacedSpeedAt(parW, balance) / slope;
  const longest: Quiet = { seconds: 0, from: 0, to: 0 };
  let from = 0;
  for (const to of beats) {
    const seconds = (to - from) / speed;
    if (seconds > longest.seconds) Object.assign(longest, { seconds, from, to });
    from = to;
  }
  return longest;
}
