import { atan2, cos, PI, sin } from '../../core/dmath';
import type { CrossingState } from './index';

/**
 * Where the ship arrives. Nothing can turn a ship at these speeds, but a drive can choose where it stops: in the last
 * seconds the pilot picks a side of the star ahead, and the brake sets the ship down there.
 */

export const APPROACH_TUNING = {
  /** The mark stands fast so long before the arrival, s on the ship's clock. */
  lock: 0.5,
  /** The stick picks a side once it is pushed so far, 0 to 1. */
  push: 0.5,
  /** A push that has become smaller by more than this is a hand that lets go, and picks nothing. */
  ease: 0.05,
  /** A mark is written down in whole steps of one part in so many of the shell's radius, 0.4 cu at 400. */
  steps: 1000,
  /** cu/s along the crossing's line at the arrival. */
  speed: 160,
};

type Vec = readonly [x: number, y: number, z: number];

/** A point of the shell as the incoming pilot sees it: shares of the radius to the right of the star and above it. */
export interface Mark {
  right: number;
  up: number;
}

/**
 * Where a system can be entered: on a ring before its star, square to the way in, or at the computer's own place. The
 * pilot picks the side of the star and the map says how far out, because at the speed of an arrival the star pulls in
 * every ship that comes too near and that nobody flies. Data of the map.
 */
export interface ArrivalShell {
  /** The star's middle, in the map's own axes. */
  readonly middle: Vec;
  /** From the disc to the star's middle, cu. No point of it is nearer than 1,200 cu to a solid body: `nearestSolid`. */
  readonly before: number;
  /** From the line through the star's middle to the ring, cu. */
  readonly radius: number;
  /** The way the ship comes in, and its roof. Units, and square to each other. */
  readonly course: Vec;
  readonly up: Vec;
  /** The computer's own mark, which stands if the pilot does nothing. It need not lie on the ring. */
  readonly own: Readonly<Mark>;
  /** The parts of the ring that can be picked, degrees up from the right, `from` below `to`. All of it if left out, and none if empty. */
  readonly sides?: readonly (readonly [from: number, to: number])[];
}

export interface Approach {
  readonly shell: ArrivalShell;
  mark: Mark;
  /** The stick at the last look, to know a push from a hand that lets go. */
  push: { x: number; y: number };
  /** s before the arrival when the mark was last moved. The computer's own is set as it locks. */
  setAt: number;
}

export const newApproach = (shell: ArrivalShell): Approach => ({
  shell,
  mark: { ...shell.own },
  push: { x: 0, y: 0 },
  setAt: APPROACH_TUNING.lock,
});

/** From the moment the ship begins to turn until the mark locks. */
export const isChoosing = ({ turned, secondsLeft }: Readonly<CrossingState>): boolean =>
  turned > 0 && secondsLeft > APPROACH_TUNING.lock;

/** Whether there is anything to pick: a map may leave only the computer's own place. */
export const hasSides = ({ sides }: Pick<ArrivalShell, 'sides'>): boolean => sides?.length !== 0;

/** The nearest side that the map allows, both in degrees up from the right. */
function allowed(wanted: number, sides: ArrivalShell['sides']): number {
  if (!sides) return wanted;
  /** Degrees from one direction to another, the short way round. */
  const between = (a: number, b: number) => {
    const turn = (((b - a) % 360) + 360) % 360;
    return Math.min(turn, 360 - turn);
  };
  const isIn = ([from, to]: readonly [number, number]) =>
    (((wanted - from) % 360) + 360) % 360 <= to - from;
  if (sides.some(isIn)) return wanted;
  const ends = sides.flat();
  return ends.reduce(
    (best, end) => (between(wanted, end) < between(wanted, best) ? end : best),
    ends[0]!,
  );
}

/**
 * One push of the stick, `x` to the right and `y` up, sets the mark on that side of the star, and there it stays when
 * the hand lets go. `back` gives it to the computer again.
 */
export function pickSide(
  approach: Approach,
  now: Readonly<CrossingState>,
  { x, y, back }: Readonly<{ x: number; y: number; back: boolean }>,
): void {
  const { push: had, shell, mark } = approach;
  const [far, before] = [Math.sqrt(x * x + y * y), Math.sqrt(had.x * had.x + had.y * had.y)];
  const isNew = x !== had.x || y !== had.y;
  // A push that is held already as the choice opens counts too.
  if (!isChoosing(now) || !hasSides(shell)) return;
  approach.push = { x, y };
  let { right, up } = mark;
  if (back) ({ right, up } = shell.own);
  // Of two keys that are let go one after the other, the second would be a side of its own.
  else if (isNew && far >= APPROACH_TUNING.push && far >= before - APPROACH_TUNING.ease) {
    const side = (allowed((atan2(y, x) * 180) / PI, shell.sides) * PI) / 180;
    [right, up] = [cos(side), sin(side)];
  }
  if (right === mark.right && up === mark.up) return;
  approach.mark = { right, up };
  approach.setAt = now.secondsLeft;
}

/** The mark as it is flown and written down. The computer's own is the map's start, to the last digit. */
export function lockedMark({ mark: { right, up }, shell: { own } }: Approach): Mark {
  if (right === own.right && up === own.up) return { right, up };
  const { steps } = APPROACH_TUNING;
  // Toward the middle, so that a mark never lies beyond the ring.
  const whole = (v: number) => (Math.trunc(v * steps) + 0) / steps;
  return { right: whole(right), up: whole(up) };
}

/** Which way is right for a pilot who comes in along `course` with the roof `up`. A map's axes are left-handed. */
export const rightOf = ({ course: c, up: u }: Pick<ArrivalShell, 'course' | 'up'>): Vec => [
  u[1] * c[2] - u[2] * c[1],
  u[2] * c[0] - u[0] * c[2],
  u[0] * c[1] - u[1] * c[0],
];

/** Where the ship is as it arrives and how it moves, in the map's axes, cu and cu/s. */
export function arrivalAt(shell: ArrivalShell, mark: Readonly<Mark>) {
  const { middle, before, radius, course, up } = shell;
  const right = rightOf(shell);
  const { speed } = APPROACH_TUNING;
  const place = (i: 0 | 1 | 2) =>
    middle[i] - before * course[i] + radius * (mark.right * right[i] + mark.up * up[i]);
  return {
    ...{ x: place(0), y: place(1), z: place(2) },
    ...{ vx: course[0] * speed, vy: course[1] * speed, vz: course[2] * speed },
  };
}

/**
 * cu between the shell and the nearest surface of a solid body, below 0 if one reaches through it. It must be 1,200 or
 * more: the drive covers that much in its last 0.19 s at a push of k = 0.2 s, so the computer aims no nearer.
 */
export function nearestSolid(
  { middle, before, radius, course }: ArrivalShell,
  bodies: readonly Readonly<{ x: number; y: number; z: number; radius: number }>[],
): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const body of bodies) {
    const [x, y, z] = [body.x - middle[0], body.y - middle[1], body.z - middle[2]];
    const along = x * course[0] + y * course[1] + z * course[2];
    const aside = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
    const beside = Math.max(0, aside - radius);
    const ahead = along + before;
    const away = Math.sqrt(beside * beside + ahead * ahead);
    nearest = Math.min(nearest, away - body.radius);
  }
  return nearest;
}
