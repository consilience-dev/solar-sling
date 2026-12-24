import type { Dir } from '../../flight/index';
import type { Race, Ring } from './types';

/** The first ring of the course that is not taken yet, bonus rings aside, or the destination. */
export function nextRing(s: Readonly<Race>): Ring {
  return s.leg.gates.find((g, i) => !g.isBonus && s.gateTaken[i] === 0) ?? s.leg.destination;
}

export function wayToRing(s: Readonly<Race>): Dir {
  const ring = nextRing(s);
  return [ring.x - s.x, ring.y - s.y, ring.z - s.z];
}
