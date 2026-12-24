import { momentum } from '@/sim';
import { across, beside, cross, length, minus, plus, times, unit, type Vec } from './maths';

/** An open map: a start, a star to charge at, and a gate that is shut until the ship is charged. */
export interface Track extends momentum.FlightLeg {
  id: string;
  version: number;
  /** The way that the ship's computer draws, from the start to the gate. */
  guide?: momentum.FlightPickup[];
  /** Where a ship may come out of a crossing, if the pilot can choose. */
  arrival?: Arrival;
}

/** A flat disc before the star. The computer's own place on it, in shares of its radius, is where the map begins. */
export interface Arrival {
  radius: number;
  /** Nearer to the middle than this nobody may arrive. Without it the whole disc is free. */
  least?: number;
  /** The way the ship flies in, and its roof: unit vectors, square to each other. */
  course: Vec;
  up: Vec;
  own: { right: number; up: number };
}

/** A place on the disc, in shares of its radius: right of the star and above it. */
export type Mark = readonly [right: number, up: number];

/** The same map with another ring to arrive on, from `least` to `radius` cu. The computer's own place stays where it is. */
export function withRing(arrival: Arrival, least: number, radius: number): Arrival {
  const share = arrival.radius / radius;
  const { right, up } = arrival.own;
  return { ...arrival, least, radius, own: { right: right * share, up: up * share } };
}

/** The nearest place to a mark at which a ship may arrive. */
export function onRing({ radius, least = 0 }: Arrival, [right, up]: Mark): Mark {
  const far = Math.sqrt(right * right + up * up);
  if (far === 0) return [least / radius, 0];
  const scale = Math.min(1, Math.max(far, least / radius)) / far;
  return [right * scale, up * scale];
}

/** So far from the computer's own place does a ship arrive that was sent to a mark, cu. Without a mark it is there. */
export function shifted({ track: { arrival } }: Place, mark: Mark | null): Vec {
  if (!arrival || !mark) return [0, 0, 0];
  const { radius, course, up, own } = arrival;
  const right = times(cross(up, course), (mark[0] - own.right) * radius);
  return plus(right, up, (mark[1] - own.up) * radius);
}

/** The chosen ship: it keeps its drift, has the sling and no keel. */
export const SHIP: Readonly<momentum.FlightTuning> = {
  ...momentum.FLIGHT_TUNING,
  keelBite: 0,
  startFuel: 100,
};

/** The same without the three boosts that it starts with. */
export const WITHOUT_BOOSTS: Readonly<momentum.FlightTuning> = { ...SHIP, startCharges: 0 };

/** The stream's speed counts for nothing here, but a flight has one. */
export const ENTRY_W = 0.8;

/** A track as the pilots need it: seen from the middle of its star. */
export interface Place {
  track: Track;
  /** The ship that is flown. */
  ship: Readonly<momentum.FlightTuning>;
  star: momentum.FlightGate;
  /** From the star to the start and to the gate, cu. */
  start: Vec;
  gate: Vec;
  /** Unit vectors: from the start to the gate, square to it up, and square to both toward the inside of the bend. */
  on: Vec;
  up: Vec;
  inside: Vec;
}

export function placeOf(track: Track, ship: Place['ship'] = SHIP): Place {
  const star = track.gates.find((g) => g.light);
  if (!star || !track.destination.isShut)
    throw new Error(
      `${track.id} is no open map: it needs a star with light and a gate that is shut`,
    );
  const middle: Vec = [star.x, star.y, star.z];
  const start = times(middle, -1);
  const { x, y, z } = track.destination;
  const gate = minus([x, y, z], middle);
  const on = unit(minus(gate, start));
  // The point of the straight way from start to gate that is nearest to the star.
  const straight = across(start, on);
  const inside = length(straight) > star.radius / 2 ? unit(straight) : beside(on, [1, 0, 0]);
  const over = cross(on, inside);
  const up = over[1] < 0 ? times(over, -1) : over;
  return { track, ship, star, start, gate, on, up, inside };
}

export const toMap = ({ star }: Place, v: Readonly<Vec>): Vec => plus([star.x, star.y, star.z], v);
export const fromStar = (
  { star }: Place,
  at: Readonly<{ x: number; y: number; z: number }>,
): Vec => [at.x - star.x, at.y - star.y, at.z - star.z];
