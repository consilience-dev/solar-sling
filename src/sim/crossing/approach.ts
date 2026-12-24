import type { CrossingState } from './index';

/**
 * Where the ship arrives. Nothing can turn a ship at these speeds, but a drive can choose where it stops: in the last
 * seconds the pilot moves one mark over the arrival shell of the system ahead, and the brake sets the ship down on it.
 */

export const APPROACH_TUNING = {
  /** The mark stands fast so long before the arrival, s on the ship's clock. */
  lock: 0.5,
  /** With the stick held right over, shell radii a second. */
  pace: 0.9,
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
 * Where a system can be entered: a disc before its star, square to the way in. It is only wide enough to choose a side
 * of the star and how wide of it to pass. A pilot who could arrive anywhere round the star would arrive straight across
 * it from the gate, and nothing would be left of the turn. Data of the map.
 */
export interface ArrivalShell {
  /** The star's middle, in the map's own axes. */
  readonly middle: Vec;
  /** From the disc to the star's middle, cu. No point of it is nearer than 1,200 cu to a solid body: `nearestSolid`. */
  readonly before: number;
  /** The farthest that a mark lies to the side of the line through the star's middle, cu. */
  readonly radius: number;
  /** The way the ship comes in, and its roof. Units, and square to each other. */
  readonly course: Vec;
  readonly up: Vec;
  /** The computer's own mark, which stands if the pilot does nothing. */
  readonly own: Readonly<Mark>;
}

export interface Approach {
  readonly shell: ArrivalShell;
  mark: Mark;
  /** s before the arrival when the mark was last moved. The computer's own is set as it locks. */
  setAt: number;
}

export const newApproach = (shell: ArrivalShell): Approach => ({
  shell,
  mark: { ...shell.own },
  setAt: APPROACH_TUNING.lock,
});

/** From the moment the ship begins to turn until the mark locks. */
export const isChoosing = ({ turned, secondsLeft }: Readonly<CrossingState>): boolean =>
  turned > 0 && secondsLeft > APPROACH_TUNING.lock;

/** Moves the mark for `dt` seconds of the player's time: `x` to the right and `y` up, -1 to 1. The rim stops it. */
export function moveMark(
  approach: Approach,
  now: Readonly<CrossingState>,
  { x, y }: Readonly<{ x: number; y: number }>,
  dt: number,
): void {
  if (!isChoosing(now) || (x === 0 && y === 0)) return;
  const { pace } = APPROACH_TUNING;
  const { mark } = approach;
  const right = mark.right + x * pace * dt;
  const up = mark.up + y * pace * dt;
  const wide = Math.max(1, Math.sqrt(right * right + up * up));
  mark.right = right / wide;
  mark.up = up / wide;
  approach.setAt = now.secondsLeft;
}

/** The mark as it is flown and written down. */
export function lockedMark({ mark: { right, up } }: Approach): Mark {
  const { steps } = APPROACH_TUNING;
  // Toward the middle, so that a mark on the rim does not leave the shell.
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
