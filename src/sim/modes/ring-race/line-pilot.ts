import { type Dir, STEP_SECONDS } from '../../flight/index';
import { addPull } from '../../map/index';
import {
  at,
  dot,
  idle,
  length,
  minus,
  type Pilot,
  plus,
  push,
  times,
  unit,
  velocity,
} from './pilots';

export interface Stop {
  x: number;
  y: number;
  z: number;
  speed: number;
  /** Throws the sling there, and holds it until the ship flies toward the next one. */
  sling?: boolean;
}

/** A way through a course that somebody knows by heart: places to fly to one after another, and how fast, cu/s. */
export interface Line {
  stops: Stop[];
  /** So near is there, cu. Without it, 60. */
  room?: number;
  /** Sees everything this much late, s. */
  delay?: number;
}

const TUNING = {
  room: 60,
  /** Going away again from this near is as good as there, cu. */
  passed: 250,
  /** Makes good a change of velocity in so many seconds, and leaves smaller pushes than this alone, cu/s². */
  settle: 0.4,
  slack: 50,
  /** Lets go of the sling this near to the next way: the cosine of 10 degrees. */
  letGo: 0.985,
  /** Throws it once the nose leans so far off the way, toward the next place: the cosine of 10 degrees. */
  lean: 0.985,
};

/** Flies a line by hand, with stick and thrust, and the sling where the line says so: no dodge, no boost. After the last stop it coasts. */
export function linePilot({ stops, room = TUNING.room, delay = 0 }: Line): Pilot {
  const late = Math.round(delay / STEP_SECONDS);
  const seen: { need: Dir; sling: boolean }[] = [];
  let on = 0;
  let last = Number.POSITIVE_INFINITY;
  let isSwinging = false;
  return (s) => {
    let stop = stops[on];
    if (!stop) return idle();
    const far = length(minus(at(stop), at(s)));
    const isThere = far < room || (far > last && far < TUNING.passed);
    if (!isSwinging && on < stops.length - 1 && isThere) {
      isSwinging = stop.sling ?? false;
      on += 1;
      last = Number.POSITIVE_INFINITY;
      stop = stops[on]!;
    } else last = far;
    const way = unit(minus(at(stop), at(s)));
    if (isSwinging && dot(unit(velocity(s)), way) > TUNING.letGo) isSwinging = false;
    const goal = times(way, stop.speed);
    const pull: Dir = [0, 0, 0];
    for (const p of s.leg.pulls ?? []) addPull(p, s, pull, s.t, [s.vx, s.vy, s.vz]);
    const need = plus(times(minus(goal, velocity(s)), 1 / TUNING.settle), pull, -1);
    seen.push({ need, sling: isSwinging });
    const now = seen.length > late ? seen.shift()! : seen[0]!;
    const hands = push(s, now.need);
    const thrust = hands.thrust && length(now.need) > TUNING.slack;
    // The sling goes to the side to which the nose leans.
    const leans = dot(s.nose, unit(velocity(s))) < TUNING.lean;
    return { ...hands, thrust, sling: now.sling && (leans || s.sling !== null) };
  };
}
