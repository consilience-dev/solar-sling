import { Color, Vector3 } from 'three';
import { map, type momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';

type Ring = momentum.FlightGate & {
  /** Which way it faces. Rings without one face along the leg. */
  normal?: momentum.Dir;
};

/** Rings of the course are green. A bonus ring is violet, so that it cannot be taken for the next one. */
export const colorOf = (ring: momentum.FlightGate): Color =>
  ring.isBonus ? BONUS : GAME_COLORS.gain;
const BONUS = new Color('#c48bff');

/** The lock on the destination. Other locks are the index of a ring. */
export const DESTINATION = -1;

/**
 * A free flight has no rings, and its destination is out of reach: nothing points anywhere. A lesson, where nothing
 * can wreck the ship, may have nothing but its last gate.
 */
export const isFree = (leg: momentum.FlightLeg): boolean => leg.gates.length === 0 && !leg.isSafe;

/** A target that is taken by gathering its light, and not flown through: a star, which has no ring round it. */
export const isLight = (ring: momentum.FlightGate): boolean =>
  (ring as { light?: unknown }).light !== undefined;

/** The last gate of some courses is shut until everything but the bonus rings is taken. */
export const isShut = (leg: momentum.FlightLeg, s: momentum.FlightState): boolean =>
  (leg.destination as { isShut?: boolean }).isShut === true && firstRing(leg, s) !== DESTINATION;

/** The ring that a lock stands for. */
export const ringAt = (leg: momentum.FlightLeg, lock: number): Ring =>
  leg.gates[lock] ?? leg.destination;

/** The first ring in the order of the course that is still to be taken, or the destination. Bonus rings are extra. */
export const firstRing = (leg: momentum.FlightLeg, s: momentum.FlightState): number =>
  leg.gates.findIndex((g, i) => !g.isBonus && !s.gateTaken[i]);

/** A star to charge at that moves says which of the lamps it is. */
type Moving = { lamp?: number };
const place: momentum.Dir = [0, 0, 0];

/** Where the middle of a ring, or of a star that moves, is at a time of the flight, in world axes. */
export function middleAt(leg: momentum.FlightLeg, ring: Ring, t: number, out: Vector3): Vector3 {
  const { lamp } = ring as Moving;
  const star = lamp === undefined ? undefined : leg.lamps?.[lamp];
  if (!star) return out.set(ring.x, ring.y, -ring.z);
  const [x, y, z] = map.placeAt(star, t, place);
  return out.set(x, y, -z);
}

/** Middle and facing of a ring in world axes. */
export function placeOf(ring: Ring, middle: Vector3, normal: Vector3): void {
  const [x, y, z] = ring.normal ?? [0, 0, 1];
  middle.set(ring.x, ring.y, -ring.z);
  normal.set(x, y, -z);
}

const middle = new Vector3();
const normal = new Vector3();

/**
 * Where a ship that coasts on crosses the plane of a ring. If it never does, the result is false and
 * `out` is a point far ahead on its course. Crossings later than `most` seconds do not count.
 */
export function crossing(
  ring: Ring,
  position: Vector3,
  velocity: Vector3,
  most: number,
  out: Vector3,
): boolean {
  placeOf(ring, middle, normal);
  const closing = velocity.dot(normal);
  const seconds = middle.sub(position).dot(normal) / closing;
  const crosses = closing !== 0 && seconds >= 0 && seconds <= most;
  out.copy(position).addScaledVector(velocity, crosses ? seconds : most);
  return crosses;
}
