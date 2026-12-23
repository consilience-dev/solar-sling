import { makeCourse, makeRingMap } from '@/gen/momentum';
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

/** The first belt course stands third, to compare; every later one is a ring map again. */
const BELTS_AT = 3;

/**
 * The course with a number, from 1: a gentle ring map, one with a hairpin and a climb, the three rings
 * between belts, and then new ring maps. `density` scales the rocks and leaves rings, wisps and orbs alone.
 */
export function courseFor(number: number, density: number): momentum.FlightLeg {
  if (number === BELTS_AT) return makeCourse(1, density);
  return makeRingMap(number, { density, isGentle: number === 1 });
}

/** Rapidity for a ring when rings do not chain: a flight's rings together are worth about as much as a system. */
export const ringWorth = (leg: Readonly<momentum.FlightLeg>): number =>
  leg.gates.length > 3 ? RING_W.many : RING_W.few;
const RING_W = { few: 0.15, many: 0.08 };

/** The ship is where a current carries it back in. */
export function isPastEdge({ x, y, z, leg, tuning }: Readonly<Flight>): boolean {
  const { bounds } = leg;
  const isOut = (at: number, [from, to]: readonly [number, number]): boolean =>
    at < from || at > to;
  if (bounds) return isOut(x, bounds.x) || isOut(y, bounds.y) || isOut(z, bounds.z);
  const { softWall, endWall } = tuning;
  return Math.hypot(x, y) > softWall || isOut(z, [-endWall, leg.length + endWall]);
}
