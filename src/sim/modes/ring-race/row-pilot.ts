import type { Dir, ShipInput } from '../../flight/index';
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
import type { Race } from './types';

/** How the pilot gets from its drift onto the row: by one dodge, by one stall, or by thrust alone. */
export type RowMove = 'dodge' | 'stall' | 'thrust';

const TUNING = {
  /** Speed along the row, cu/s. */
  cruise: 160,
  /** On the way in it mends its aim while it would pass the first pickup by more than this, cu. */
  aim: 3,
  /** But not in the last so many seconds, when it turns for the move. */
  settle: { dodge: 0.42, stall: 0.2, thrust: 0 },
  /** Share of the thrust that it counts on when it brakes onto the row, and what it adds to get there, s. */
  brakeShare: 0.8,
  brakeLead: 0.25,
  /** Off the row it steers back at so many cu/s per cu, at most so fast. */
  back: 1.5,
  backMost: 40,
  /** Speed off what it wants that is good enough, cu/s. */
  slack: 3,
  /** A nose this close to the line of its dodge (sine) turns along the row instead of the nearest way off it. */
  square: 0.7,
  /** It presses once the nose is this square to the dodge (cosine), if need be a moment late. */
  ready: 0.15,
  /** How finely it works out the direction of its dodge: halvings. */
  halvings: 24,
};

/** The row seen from the ship: which way it runs, where it begins, and how far the ship is off its line. */
interface Seen {
  row: Dir;
  first: Dir;
  off: Dir;
}

/**
 * Comes to a straight row of pickups from the side and flies along it. It steers for the first one and turns its
 * drift onto the row there: the nose alone would not do it. `late` is how long after the right moment it presses, s.
 */
export function rowPilot(move: RowMove = 'dodge', late = 0): Pilot {
  const fly = slidePilot(move, late);
  return (s) => ({ ...fly(s), drift: true });
}

/** All of it is about the drift, so the keel, if the ship has one, stays folded. */
function slidePilot(move: RowMove, late: number): Pilot {
  let isOn = false;
  let due: number | null = null;
  return (s) => {
    const seen = look(s);
    if (isOn) return follow(s, seen);
    const v = velocity(s);
    const left = dot(minus(seen.first, at(s)), v) / (dot(v, v) || 1);
    if (move === 'thrust') return brakeOnto(s, seen);
    const miss = minus(seen.first, plus(at(s), v, left));
    const press = move === 'stall' ? s.tuning.stallDelay : 0;
    if (length(miss) > TUNING.aim && left > TUNING.settle[move] + press)
      return push(s, times(miss, 1 / left));
    const way = move === 'dodge' ? dodgeOnto(s, seen) : null;
    if (due === null && left <= press) due = s.seconds + late;
    const isReady = !way || Math.abs(dot(s.nose, way)) < TUNING.ready;
    if (due !== null && s.seconds >= due && isReady && !s.dodgeWasDown) {
      isOn = true;
      if (!way) return { ...idle(), dodge: true };
      const [dirX, dirY, dirZ] = way;
      return {
        ...idle(),
        dodge: true,
        pitch: dot(way, s.up),
        yaw: dot(way, s.right),
        dirX,
        dirY,
        dirZ,
      };
    }
    const nose = way ? squareTo(way, s.nose, seen.row) : seen.row;
    return { ...push(s, nose), thrust: false };
  };
}

function look(s: Race): Seen {
  const { wisps } = s.leg;
  const first = at(wisps[0]!);
  const row = unit(minus(at(wisps.at(-1)!), first));
  const from = minus(at(s), first);
  return { row, first, off: plus(from, row, -dot(from, row)) };
}

/** Along the row at its cruise, and back to it when it is off. */
function follow(s: Race, { row, off }: Seen): ShipInput {
  const { back, backMost, cruise, slack } = TUNING;
  const far = length(off);
  const home = times(unit(off), -Math.min(backMost, back * far));
  const change = minus(plus(home, row, cruise), velocity(s));
  return length(change) > slack ? push(s, change) : { ...push(s, row), thrust: false };
}

/** Thrust alone: it waits until it has just the room to stop its drift across the row, and follows the row then. */
function brakeOnto(s: Race, seen: Seen): ShipInput {
  const v = velocity(s);
  const across = plus(v, seen.row, -dot(v, seen.row));
  const speed = length(across);
  const far = length(seen.off);
  const room = (speed * speed) / (2 * TUNING.brakeShare * s.tuning.thrust);
  const change = times(across, -1);
  if (speed < TUNING.backMost || dot(across, seen.off) > 0) return follow(s, seen);
  const hands = push(s, change);
  return far < room + speed * TUNING.brakeLead ? hands : { ...hands, thrust: false };
}

/**
 * The direction of the dodge that turns the drift onto the row: across it the ship keeps only what brings it back when
 * it is off, and the rest of the kick goes along.
 */
function dodgeOnto(s: Race, { row, off }: Seen): Dir {
  const { dodgeKick, dodgeCut } = s.tuning;
  const v = velocity(s);
  const back = times(off, isNear(s, row, off) ? -TUNING.back : 0);
  const across = minus(plus(v, row, -dot(v, row)), back);
  const against = unit(times(across, -1));
  let [low, high] = [0, 1];
  let way = against;
  for (let i = 0; i < TUNING.halvings; i++) {
    const share = (low + high) / 2;
    way = plus(times(against, share), row, Math.sqrt(1 - share * share));
    const change = dodgeKick + Math.min(dodgeCut, Math.max(0, -dot(v, way)));
    if (share * change < length(across)) low = share;
    else high = share;
  }
  return way;
}

/** So near the row that being off it is an error, and not the way that is still to go. */
function isNear(s: Race, row: Dir, off: Dir): boolean {
  const v = velocity(s);
  return length(off) * TUNING.back < TUNING.backMost || dot(off, plus(v, row, -dot(v, row))) > 0;
}

/** A dodge goes along the roof or a wing, so the nose has to be square to it: the nearest such way will do. */
function squareTo(way: Dir, nose: Dir, row: Dir): Dir {
  const near = plus(nose, way, -dot(nose, way));
  return length(near) > TUNING.square ? near : plus(row, way, -dot(row, way));
}
