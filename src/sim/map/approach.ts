import { hypot, PI, sin } from '@/core/dmath';
import type { Point } from '../flight/index';
import { type PathPoint, predictPath } from './predict';
import type { Target, Visitor } from './types';

const TUNING = {
  /** The hands-off way is flown so many seconds ahead, and goes on straight from there. */
  horizon: 3,
  /** And no farther than so many seconds more. */
  beyond: 12,
  /** Nearest to the ring so shortly before the end of that, it still comes nearer, s. */
  still: 0.001,
  /** Seconds until the nose is round and the ship begins to give way: to the keel, and to the engine alone. */
  keelTurning: 0.2,
  thrustTurning: 0.45,
  /** A ship that turns on its keel also slows, which gives it more time: it gets so much farther aside. */
  keelMore: 2,
};

/** `line`: with hands off it goes through. `steer`: whoever turns at once still gets through. `fast`: nobody does. */
export type Approach = 'line' | 'steer' | 'fast';

/**
 * How a ship comes to a ring, or null when it is not coming nearer or the ring is still too far off to say. `way` is where it goes with hands off, from
 * `predictPath` or `flyAhead`, and begins at the ship as it is now.
 */
export function approachTo(
  s: Readonly<Visitor>,
  ring: Readonly<Target>,
  way: readonly PathPoint[] = predictPath(s, TUNING.horizon),
): Approach | null {
  const met = meets(way, ring);
  if (!met) return null;
  if (met.miss < ring.radius) return 'line';
  return met.miss - ring.radius < shiftIn(s, met.seconds) ? 'steer' : 'fast';
}

/** How far to the side a ship can get in so many seconds, cu. */
function shiftIn(s: Readonly<Visitor>, seconds: number): number {
  const { drifting, engine, isDry, vx, vy, vz, gas } = s;
  const { keelBite, keelGrip, leadMost, thrust, reserveThrust } = s.tuning;
  const push = thrust * (isDry ? reserveThrust : 1);
  const hasKeel = keelBite > 0 && !drifting && engine === 'rocket';
  // The nose leads the way by no more than the keel lets it, and a slow ship then has little for it to bite on.
  const speed = hypot(hypot(vx - gas[0], vy - gas[1]), vz - gas[2]);
  const most = leadMost > 0 ? keelGrip * speed * sin((leadMost * PI) / 180) : keelBite;
  const force = hasKeel ? TUNING.keelMore * Math.min(keelBite, most) : push;
  const left = Math.max(0, seconds - (hasKeel ? TUNING.keelTurning : TUNING.thrustTurning));
  return 0.5 * force * left * left;
}

/** Where the way crosses the plane of the ring, or comes nearest to its middle: how far from it, and when. */
function meets(
  way: readonly PathPoint[],
  { x, y, z, normal: [nx, ny, nz] = [0, 0, 1] }: Readonly<Target>,
): { miss: number; seconds: number } | null {
  const height = (p: Point): number => (p.x - x) * nx + (p.y - y) * ny + (p.z - z) * nz;
  const [first, last] = [way[0], way.at(-1)];
  if (!first || !last || way.length < 2) return null;
  const before = way.at(-2)!;
  const long = TUNING.beyond / (last.seconds - before.seconds);
  const beyond: PathPoint = {
    x: last.x + (last.x - before.x) * long,
    y: last.y + (last.y - before.y) * long,
    z: last.z + (last.z - before.z) * long,
    seconds: last.seconds + TUNING.beyond,
  };
  let nearest = { miss: hypot(hypot(first.x - x, first.y - y), first.z - z), seconds: 0 };
  let a = first;
  for (const b of [...way.slice(1), beyond]) {
    const [from, to] = [height(a), height(b)];
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const at = (f: number) => ({
      miss: hypot(hypot(a.x + dx * f - x, a.y + dy * f - y), a.z + dz * f - z),
      seconds: a.seconds + (b.seconds - a.seconds) * f,
    });
    if (from * to <= 0 && from !== to) return at(from / (from - to));
    const moved = dx * dx + dy * dy + dz * dz;
    if (moved > 0) {
      const f = ((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / moved;
      const here = at(Math.min(1, Math.max(0, f)));
      if (here.miss < nearest.miss) nearest = here;
    }
    a = b;
  }
  // At the end of the way it still comes nearer, so the ring is too far off to say.
  return nearest.seconds > 0 && nearest.seconds < beyond.seconds - TUNING.still ? nearest : null;
}
