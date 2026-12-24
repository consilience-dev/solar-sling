import { type Dir, type ShipInput, STEP_SECONDS } from '../../flight/index';
import { nextRing } from '../ring-race/course';
import { type Pilot, pushWay, type Race } from '../ring-race/index';
import {
  at,
  dot,
  idle,
  length,
  minus,
  plus,
  push,
  times,
  unit,
  velocity,
} from '../ring-race/pilots';
import type { LessonMove, LessonTask } from './types';

/**
 * Who flies the lessons: the pilot who shows a move, and somebody who tries it for the first time. They fly alike. The
 * second only sees everything late, and is a little early or late with what they see coming.
 */
export interface Hand {
  /** Seconds between seeing where to go and doing it. */
  late?: number;
  /** How far off the right moment each move is, s, one after another and then from the start again. */
  timing?: readonly number[];
  /** What it flies at between moves, cu/s. */
  speed?: number;
}

const TUNING = {
  cruise: 260,
  /** Speed off the wanted velocity that is good enough, cu/s. */
  slack: 12,
  /** Stopping: how fast it goes there, what the turn end for end takes, s, the share of the thrust it counts on, and at what speed it is at rest, cu/s. */
  stopSpeed: 130,
  stopTurn: 0.1,
  stopShare: 0.95,
  stopped: 6,
  /** It lets a swing go once its way passes the middle of the gate within this share of the radius. */
  swingAim: 0.3,
  /** Or, at its nearest, within so many radii. */
  swingWide: 2,
  /** A swing that finds no such way ends after so long, s. */
  swingLongest: 4,
  /** The nose leans at least so far off the way for a throw (sine), and to the side of the gate (cosine). */
  lean: 0.2,
  toSide: 0.95,
  /** The first swing of a weave comes so long after the gate before it, s. */
  weaveWait: 0.1,
  /** So long before it would touch a rock it dodges, s: out of the way, or to burst it. */
  dodgeBefore: 0.75,
  breakBefore: 0.15,
  /** Coming down on a hull: speed onto it, cu/s, how far the nose dips (its share of the push), and how high it lets go. */
  sink: 16,
  dip: 0.35,
  /** Out of the gas once it is this thin. */
  out: 0.05,
  /** Round a star: how far from its middle, in units of where its light is counted, how fast, cu/s, and how many places on a half turn. */
  starOut: 1.35,
  starSpeed: 200,
};

/** Seconds until the ship would touch the nearest rock on its way, or Infinity. */
function untilRock(s: Race): number {
  const v = velocity(s);
  let least = Number.POSITIVE_INFINITY;
  s.leg.rocks.forEach((rock, i) => {
    if (s.rockHit[i] === 1) return;
    const way = minus(at(rock), at(s));
    const speed = length(v);
    const along = dot(way, v) / speed;
    const off = dot(way, way) - along * along;
    const reach = rock.radius + s.tuning.radius;
    if (along > 0 && off < reach * reach)
      least = Math.min(least, (along - Math.sqrt(reach * reach - off)) / speed);
  });
  return least;
}

/** What it wants to do: a change of velocity to push for, or null to leave the engine off, and where the nose goes then. */
interface Wish {
  change: Dir | null;
  nose?: Dir;
}

/** Turns a wish into hands, seen so many seconds late. */
function delayed(late: number, wish: (s: Race) => Wish): Pilot {
  const delay = Math.round(late / STEP_SECONDS);
  const seen: Wish[] = [];
  return (s) => {
    seen.push(wish(s));
    const { change, nose } = seen.length > delay ? seen.shift()! : seen[0]!;
    if (change) return push(s, change);
    return nose ? { ...push(s, nose), thrust: false } : idle();
  };
}

/** Pushes for whatever is missing on the way to the gate, against the drift. */
const toGate = (speed: number, late: number): Pilot =>
  delayed(late, (s) => {
    const change = pushWay(s, speed);
    return { change: length(change) > TUNING.slack ? change : null };
  });

type Maker = (task: LessonTask, hand: Required<Hand>) => Pilot;

const MAKERS: Record<LessonMove, Maker> = {
  stop: (_, { late, timing }) => {
    const [error = 0] = timing;
    let phase: 'go' | 'turn' | 'burn' = 'go';
    let isNew = true;
    return (s) => {
      const way = minus(at(s.leg.destination), at(s));
      const v = velocity(s);
      const speed = length(v);
      const far = length(way);
      if (phase === 'go' && speed >= Math.min(TUNING.stopSpeed, far / 2)) phase = 'turn';
      const lead = isNew ? error : 0;
      const room = (speed * speed) / (2 * TUNING.stopShare * s.tuning.thrust);
      if (phase === 'turn' && dot(way, v) / (speed || 1) < room + speed * (TUNING.stopTurn - lead))
        phase = 'burn';
      if (phase === 'burn' && speed < TUNING.stopped) {
        phase = 'go';
        isNew = false;
      }
      if (s.seconds < late) return idle();
      if (phase === 'go') return push(s, way);
      const hands = push(s, times(v, -1));
      return phase === 'burn' ? hands : { ...hands, thrust: false };
    };
  },
  push: (_, { late, speed }) => toGate(speed, late),
  swing: ({ at: from = 0 }, { late, timing, speed }) => {
    const [thrown = 0, released = 0] = timing;
    const isRight = letGo();
    const after = toGate(speed, late);
    let isOver = false;
    let isDue = false;
    return (s) => {
      if (s.sling) {
        // It sees the end coming, so it is off by its timing alone, early or late.
        if (isRight(s, released)) isOver = true;
        return { ...idle(), sling: !isOver };
      }
      if (isOver) return after(s);
      if (s.z >= from + thrown * length(velocity(s))) isDue = true;
      return throwIt(s, isDue);
    };
  },
  weave: (_, { late, timing, speed }) => {
    const after = toGate(speed, late);
    let rings = 0;
    let due = 0;
    let isOver = true;
    let began = 0;
    let swings = 0;
    let returns = 0;
    const isRight = letGo();
    let lostFor = 0;
    return (s) => {
      const hands = after(s);
      // Past a gate it takes the way back, which begins at the gate before with the swing still to come.
      lostFor = s.offer ? lostFor + STEP_SECONDS : 0;
      if (lostFor > late) return { ...idle(), back: true };
      if (s.returns !== returns) {
        returns = s.returns;
        rings = s.gates > 0 ? -1 : 0;
      }
      if (s.sling) {
        const isLost = s.slingSeconds - began > TUNING.swingLongest;
        if (isRight(s, timing[swings % timing.length] ?? 0) || isLost) isOver = true;
        return { ...idle(), sling: !isOver };
      }
      if (s.gates !== rings) {
        rings = s.gates;
        due = s.seconds + TUNING.weaveWait + late;
        isOver = false;
      }
      if (isOver || missAt(s, 0) < TUNING.swingAim * nextRing(s).radius) return hands;
      const thrown = throwIt(s, s.seconds >= due);
      if (thrown.sling) {
        swings += 1;
        began = s.slingSeconds;
      }
      return thrown;
    };
  },
  dodge: (_, { late, timing, speed }) => aside(TUNING.dodgeBefore, late, timing, speed),
  break: (_, { late, timing, speed }) => aside(TUNING.breakBefore, late, timing, speed),
  stall: ({ at: from = 0 }, { late, timing, speed }) => {
    const [error = 0] = timing;
    const after = toGate(speed, late);
    return (s) => {
      const hands = after(s);
      if (s.stalls > 0) return s.stall > 0 ? { ...hands, thrust: false } : hands;
      return { ...idle(), dodge: s.z >= from + error * length(velocity(s)) };
    };
  },
  glide: (_, { late }) =>
    delayed(late, (s) => {
      const ahead: Dir = [0, 0, 1];
      if (s.gliding >= 0 || s.glides > 0) return { change: null, nose: ahead };
      // The nose dips a little, with the belly still toward the hull, until the ship sinks.
      const down: Dir = [0, -TUNING.dip, 1];
      return s.vy > -TUNING.sink ? { change: down } : { change: null, nose: ahead };
    }),
  leave: (_, { late, speed }) => {
    const after = toGate(speed, late);
    const out = delayed(late, (s) => {
      const way = minus(at(s.leg.destination), at(s));
      const along = unit(s.gas);
      return { change: plus(way, along, -dot(way, along)) };
    });
    let isOut = false;
    return (s) => {
      if (s.seconds > 0.5 && s.mist < TUNING.out) isOut = true;
      const hands = after(s);
      const first = out(s);
      return isOut ? hands : first;
    };
  },
  charge: (_, { late, speed }) => {
    const after = toGate(speed, late);
    const round = delayed(late, (s) => {
      const star = s.leg.gates[0]!;
      const reach = TUNING.starOut * star.light!.at;
      const off = minus(at(s), at(star));
      const v = velocity(s);
      // Round the star the way it is already going, and back to the distance it wants.
      const out = unit(off);
      const side = unit(plus(v, out, -dot(v, out)));
      const pull = (length(off) - reach) / reach;
      const want = times(unit(plus(side, out, -2 * pull)), TUNING.starSpeed);
      const force = (s.leg.pulls ?? []).reduce((sum, p) => {
        const share = Math.min(1, p.near / length(off));
        return sum + p.pull * share * share;
      }, 0);
      const bend = (TUNING.starSpeed * TUNING.starSpeed) / length(off);
      // What the star does not bend, the engine does.
      const change = plus(minus(want, v), out, (force - bend) / 2);
      return { change: length(change) > 2 * TUNING.slack ? change : null };
    });
    return (s) => (nextRing(s).light ? round(s) : after(s));
  },
};

/**
 * Says when to let a swing go: once the way leads through the gate, or is as near to that as it gets on a circle that
 * lies askew. It is `late` seconds off the moment, early below 0.
 */
function letGo(): (s: Race, late: number) => boolean {
  let last = Number.POSITIVE_INFINITY;
  return (s, late) => {
    const miss = missAt(s, late);
    const { radius } = nextRing(s);
    const isNearest = miss > last && last < TUNING.swingWide * radius;
    last = miss;
    if (miss >= TUNING.swingAim * radius && !isNearest) return false;
    last = Number.POSITIVE_INFINITY;
    return true;
  };
}

/** How far from the middle of the gate the ship passes if it was let go so many seconds ago, or Infinity if it flies away. */
function missAt(s: Race, late: number): number {
  const ring = nextRing(s);
  const { sling } = s;
  let v = velocity(s);
  let p = at(s);
  if (sling && late !== 0) {
    // Where it was or will be on the circle: a turn by speed over length, a step at a time.
    const steps = Math.ceil(Math.abs(late) / STEP_SECONDS);
    const step = -Math.sign(late) * STEP_SECONDS;
    for (let i = 0; i < steps; i++) {
      const r = minus(p, at(sling));
      const force = dot(v, v) / dot(r, r);
      const speed = length(v);
      v = times(unit(plus(v, r, -force * step)), speed);
      p = plus(p, v, step);
    }
  }
  const way = minus(at(ring), p);
  const ahead = unit(v);
  const along = dot(way, ahead);
  return along > 0 ? length(plus(way, ahead, -along)) : Number.POSITIVE_INFINITY;
}

/** The nose goes to the gate, as its lean says to which side the anchor flies, and then the sling. */
function throwIt(s: Race, isDue: boolean): ShipInput {
  const way = minus(at(nextRing(s)), at(s));
  const ahead = unit(velocity(s));
  const side = unit(plus(way, ahead, -dot(way, ahead)));
  const lean = plus(s.nose, ahead, -dot(s.nose, ahead));
  const isReady = length(lean) > TUNING.lean && dot(unit(lean), side) > TUNING.toSide;
  return { ...push(s, way), thrust: false, sling: isDue && isReady && !s.slingWasDown };
}

/** Straight at the rock, one dodge so long before it, and then on to the gate. */
function aside(before: number, late: number, timing: readonly number[], speed: number): Pilot {
  const [error = 0] = timing;
  const after = toGate(speed, late);
  return (s): ShipInput => {
    if (s.dodges > 0) return after(s);
    const isTime = untilRock(s) <= before - error;
    return { ...idle(), ...(isTime && { dodge: true, yaw: 1 }) };
  };
}

export function lessonPilot(
  task: LessonTask,
  { late = 0, timing = [0], speed = TUNING.cruise }: Hand = {},
): Pilot {
  return MAKERS[task.move](task, { late, timing, speed });
}
