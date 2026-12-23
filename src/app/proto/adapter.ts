import { makeCourse } from '@/gen/momentum';
import type { momentum } from '@/sim';
import type { Hands } from './input';
import type { Gauges } from './view';

/**
 * The one place where the page meets the shape of the model, so that a change to the model's types is a
 * change here and nowhere else in the page.
 */

export type Flight = momentum.Flight;

/** Hull pips of a fresh ship. */
export const HULL = 4;

/** The page's hands are the model's input as they are. */
export const toModel = (hands: Readonly<Hands>): momentum.FlightInput => hands;

export function gaugesOf(s: Readonly<Flight>, out: Gauges): Gauges {
  out.fuel = s.fuel / s.tuning.maxFuel;
  out.boosts = s.boostCharges;
  return out;
}

export const spentOf = (
  s: Readonly<Flight>,
): { fuelBurned: number; boostsUsed: number; emptySeconds: number } => ({
  fuelBurned: s.fuelBurned,
  boostsUsed: s.boosts,
  emptySeconds: s.emptySeconds,
});

/** The tuned course for a seed. `density` scales the rocks and leaves gates, wisps and orbs where they are. */
export function courseFor(seed: number, density: number): momentum.FlightLeg {
  return makeCourse(seed, density);
}

/** The ship is where a current carries it back in. */
export function isPastEdge({ x, y, z, leg, tuning }: Readonly<Flight>): boolean {
  const { bounds } = leg;
  const isOut = (at: number, [from, to]: readonly [number, number]): boolean =>
    at < from || at > to;
  if (bounds) return isOut(x, bounds.x) || isOut(y, bounds.y) || isOut(z, bounds.z);
  const { softWall, endWall } = tuning;
  return Math.hypot(x, y) > softWall || isOut(z, [-endWall, leg.length + endWall]);
}
