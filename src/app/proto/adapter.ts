import { makeCourse, makeRingMap } from '@/gen/momentum';
import { momentum } from '@/sim';
import type { Hands } from '../controls/input';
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

/** The number of the open space without rings. */
export const FREE_FLIGHT = 0;
/** The model wants somewhere to arrive. In free flight that is far beyond where anybody can fly, cu. */
const NOWHERE = 1e6;

/** Nothing to collect and nowhere to arrive: the ship, the rocks and the landmark. */
export const isFreeFlight = (leg: Readonly<momentum.FlightLeg>): boolean => leg.gates.length === 0;

function openSpace(density: number): momentum.FlightLeg {
  const map = makeRingMap(1, { density, isGentle: true });
  const destination = { ...map.destination, x: 0, y: 0, z: NOWHERE };
  return { ...map, gates: [], wisps: [], orbs: [], destination };
}

/** In free flight nothing runs out, so that a pilot can try things for as long as they like. */
export function keepFresh(s: Flight): void {
  s.fuel = s.tuning.maxFuel;
  s.boostCharges = Math.max(s.boostCharges, 1);
  s.hull = HULL;
  s.w = s.entryW;
}

/** Seconds until the tow. */
export const clockFor = (leg: Readonly<momentum.FlightLeg>): number =>
  isFreeFlight(leg) ? Number.POSITIVE_INFINITY : momentum.FLIGHT_TUNING.clock;

/**
 * The course with a number, from 1: a gentle ring map, one with a hairpin and a climb, the three rings
 * between belts, and then new ring maps. `density` scales the rocks and leaves rings, wisps and orbs alone.
 * Without ring maps all are of the third kind.
 */
export function courseFor(number: number, density: number, hasRingMaps = true): momentum.FlightLeg {
  if (!hasRingMaps) return makeCourse(number, density);
  if (number === FREE_FLIGHT) return openSpace(density);
  if (number === BELTS_AT) return makeCourse(1, density);
  return makeRingMap(number, { density, isGentle: number === 1 });
}

/** Rapidity for a ring when rings do not chain: a flight's rings together are worth about as much as a system. */
export const ringWorth = (leg: Readonly<momentum.FlightLeg>): number =>
  leg.gates.length > 3 ? RING_W.many : RING_W.few;
const RING_W = { few: 0.15, many: 0.08 };

/** Rings taken: those that the course asks for, how many it asks for, and those that are extra. */
export function ringsOf({ leg, gateTaken }: Readonly<Flight>): {
  gates: number;
  gatesOf: number;
  bonus: number;
} {
  const out = { gates: 0, gatesOf: 0, bonus: 0 };
  leg.gates.forEach(({ isBonus }, i) => {
    if (!isBonus) out.gatesOf += 1;
    if (gateTaken[i]) out[isBonus ? 'bonus' : 'gates'] += 1;
  });
  return out;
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
