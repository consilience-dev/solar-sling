import { type Dir, STEP_SECONDS } from '../../flight/index';
import { addPull } from '../../map/index';
import { at, idle, length, minus, type Pilot, plus, push, times, unit, velocity } from './pilots';

/** A way through a course that somebody knows by heart: places to fly to one after another, and how fast, cu/s. */
export interface Line {
  stops: { x: number; y: number; z: number; speed: number }[];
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
};

/** Flies a line by hand, with stick and thrust alone: no sling, no dodge, no boost. After the last stop it coasts. */
export function linePilot({ stops, room = TUNING.room, delay = 0 }: Line): Pilot {
  const late = Math.round(delay / STEP_SECONDS);
  const seen: Dir[] = [];
  let on = 0;
  let last = Number.POSITIVE_INFINITY;
  return (s) => {
    let stop = stops[on];
    if (!stop) return idle();
    const far = length(minus(at(stop), at(s)));
    if (on < stops.length - 1 && (far < room || (far > last && far < TUNING.passed))) {
      on += 1;
      last = Number.POSITIVE_INFINITY;
      stop = stops[on]!;
    } else last = far;
    const goal = times(unit(minus(at(stop), at(s))), stop.speed);
    const pull: Dir = [0, 0, 0];
    for (const p of s.leg.pulls ?? []) addPull(p, s, pull, s.t, [s.vx, s.vy, s.vz]);
    seen.push(plus(times(minus(goal, velocity(s)), 1 / TUNING.settle), pull, -1));
    const need = seen.length > late ? seen.shift()! : seen[0]!;
    const hands = push(s, need);
    return { ...hands, thrust: hands.thrust && length(need) > TUNING.slack };
  };
}
