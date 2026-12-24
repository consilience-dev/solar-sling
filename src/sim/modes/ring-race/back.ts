import type { Dir } from '../../flight/index';
import { crossedAt } from '../../map/index';
import { nextRing, wayToRing } from './course';
import type { Race, Ring } from './types';

/** What there is for a pilot who is lost. */

/**
 * Whether the way back to the last ring is offered after a step that began at `from`, bound for `ring`. It is a net
 * for a pilot who is lost and no brake for one who is not, so it works at no other time.
 */
export function offerBack(s: Race, from: Readonly<Dir>, ring: Ring, dt: number): void {
  const { backAway, backFar, backNear, backSlow } = s.tuning;
  const isOnCourse = nextRing(s) !== ring;
  if (isOnCourse) takeOffer(s);
  // A star is swung round, so to fly past it or away from it, or from the gate behind it, is no sign of being lost.
  const isRace = !s.leg.gates.some(({ light }) => light);
  const [x, y, z] = wayToRing(s);
  s.awayFor = isRace && x * s.vx + y * s.vy + z * s.vz < 0 ? s.awayFor + dt : 0;
  // Farther out the plane of a ring says nothing about where a ship is going.
  s.hasPassed ||= isRace && !isOnCourse && crossedAt(s, from, ring) < backNear * backNear;
  const far = Math.sqrt(x * x + y * y + z * z);
  // Past the plane, a ship may still be on its way to a ring that stands askew. Once it is missed, it is missed.
  if (s.offer === 'missed' || (s.hasPassed && s.awayFor > 0)) s.offer = 'missed';
  else if (s.awayFor >= backAway && far > backFar) s.offer = 'away';
  else if (s.fuel <= 0 && speedOf(s) < backSlow) s.offer = 'empty';
  else s.offer = null;
}

/** It is over once the ship is back, or has the ring. */
export function takeOffer(s: Race): void {
  s.offer = null;
  s.hasPassed = false;
  s.awayFor = 0;
}

const speedOf = ({ vx, vy, vz }: Race): number => Math.sqrt(vx * vx + vy * vy + vz * vz);

/**
 * Where to push to get to the next ring at this speed, as the change of velocity that is missing. The nose belongs
 * there, on the far side of the ring from the drift. At the ring itself it only leads round it.
 */
export function pushWay(s: Readonly<Race>, speed = s.tuning.entrySpeed): Dir {
  return pushTo(nextRing(s), s, speed);
}

/** The same for any ring, of a ship at a place with a velocity. */
export function pushTo(
  ring: Readonly<Pick<Ring, 'x' | 'y' | 'z'>>,
  s: Readonly<Pick<Race, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>>,
  speed: number,
): Dir {
  const [x, y, z] = [ring.x - s.x, ring.y - s.y, ring.z - s.z];
  const share = speed / (Math.sqrt(x * x + y * y + z * z) || 1);
  return [x * share - s.vx, y * share - s.vy, z * share - s.vz];
}
