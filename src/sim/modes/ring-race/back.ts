import type { Dir } from '../../flight/index';
import { nextRing } from './step';
import type { Race } from './types';

/** What a page can tell a pilot who is lost. */

const TUNING = {
  /** On a course of rings, lost is who flies away from the next one for so long, s, and is farther from it than this, cu, */
  away: 2,
  far: 600,
  /** or has an empty tank and is slower than this, cu/s. */
  slow: 60,
};

/** Watches one flight for the moment to offer the way back to the last ring. */
export class LostWatch {
  private away = 0;

  /** Call it once a step, or once a frame with its seconds. True for as long as the pilot is lost. */
  update(s: Readonly<Race>, dt: number): boolean {
    const [x, y, z] = wayToRing(s);
    // A star is swung round, so to fly away from it, or from the gate behind it, is no sign of being lost.
    const isRace = !s.leg.gates.some(({ light }) => light);
    const isAway = isRace && x * s.vx + y * s.vy + z * s.vz < 0;
    this.away = isAway ? this.away + dt : 0;
    const far = Math.sqrt(x * x + y * y + z * z);
    if (this.away >= TUNING.away && far > TUNING.far) return true;
    return s.fuel <= 0 && Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz) < TUNING.slow;
  }
}

/**
 * Where to push to get to the next ring at this speed, as the change of velocity that is missing. The nose belongs
 * there, on the far side of the ring from the drift. At the ring itself it only leads round it.
 */
export function pushWay(s: Readonly<Race>, speed = s.tuning.entrySpeed): Dir {
  const [x, y, z] = wayToRing(s);
  const share = speed / (Math.sqrt(x * x + y * y + z * z) || 1);
  return [x * share - s.vx, y * share - s.vy, z * share - s.vz];
}

function wayToRing(s: Readonly<Race>): Dir {
  const ring = nextRing(s);
  return [ring.x - s.x, ring.y - s.y, ring.z - s.z];
}
