import type { Point, Ship } from '../flight/index';
import type { PathPoint } from './predict';
import type { Target } from './types';

const TUNING = {
  /** A way that was flown to its end goes on straight for so long, s, so that a ring is told of early. */
  beyond: 3,
  /** One that ended sooner has met something, or the last gate, whose plane may lie just past its last place. */
  ended: 0.1,
};

/** Where the ship crosses the plane of a ring with hands off. */
export interface RingAim extends Point {
  /** Until it does. */
  seconds: number;
  /** How far from the middle of the ring that is, cu. */
  aside: number;
  /** The whole hull fits through there. */
  isThrough: boolean;
}

/** The hands-off way of a ship from `predictPath` or `flyAhead`, and the horizon that it was flown to, s. */
export interface FlownWay {
  places: readonly PathPoint[];
  horizon: number;
}

type Moving = Readonly<Pick<Ship, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'tuning'>>;

/**
 * The next crossing of the plane of `ring`, or null when there is none in the time looked ahead. The way may have
 * begun `since` seconds ago: what the pilot has done from then on moves the rest of it, as a push does that goes on
 * straight. So the aim answers at once, while the way itself is only worked out now and then.
 */
export function ringAim(
  s: Moving,
  ring: Readonly<Target>,
  { places, horizon }: FlownWay,
  since = 0,
): RingAim | null {
  const next = places.findIndex(({ seconds }) => seconds > since);
  const [before, after, last] = [places[next - 1], places[next], places.at(-1)];
  if (!before || !after || !last) return null;
  const slope = slopeOf(before, after);
  const gone = since - before.seconds;
  // How far the ship is from where that way had it by now, and how much faster.
  const off = [
    s.x - before.x - slope[0] * gone,
    s.y - before.y - slope[1] * gone,
    s.z - before.z - slope[2] * gone,
  ] as const;
  const more = [s.vx - slope[0], s.vy - slope[1], s.vz - slope[2]] as const;
  const moved = (p: PathPoint): PathPoint => {
    const t = p.seconds - since;
    return {
      x: p.x + off[0] + more[0] * t,
      y: p.y + off[1] + more[1] * t,
      z: p.z + off[2] + more[2] * t,
      seconds: t,
    };
  };
  const way = [{ x: s.x, y: s.y, z: s.z, seconds: 0 }, ...places.slice(next).map(moved)];
  const [a, b] = [way.at(-2)!, way.at(-1)!];
  const [ux, uy, uz] = slopeOf(a, b);
  const { beyond, ended } = TUNING;
  const on = last.seconds < horizon - 1e-6 ? ended : beyond;
  way.push({ x: b.x + ux * on, y: b.y + uy * on, z: b.z + uz * on, seconds: b.seconds + on });

  const [nx, ny, nz] = ring.normal ?? [0, 0, 1];
  const height = (p: Point): number =>
    (p.x - ring.x) * nx + (p.y - ring.y) * ny + (p.z - ring.z) * nz;
  for (let i = 1; i < way.length; i++) {
    const [p, q] = [way[i - 1]!, way[i]!];
    const [from, to] = [height(p), height(q)];
    if (from * to > 0 || from === to) continue;
    const f = from / (from - to);
    const x = p.x + (q.x - p.x) * f;
    const y = p.y + (q.y - p.y) * f;
    const z = p.z + (q.z - p.z) * f;
    const [dx, dy, dz] = [x - ring.x, y - ring.y, z - ring.z];
    const aside = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const seconds = p.seconds + (q.seconds - p.seconds) * f;
    return { x, y, z, seconds, aside, isThrough: aside <= ring.radius - s.tuning.radius };
  }
  return null;
}

function slopeOf(a: PathPoint, b: PathPoint): [number, number, number] {
  const t = b.seconds - a.seconds;
  return [(b.x - a.x) / t, (b.y - a.y) / t, (b.z - a.z) / t];
}
