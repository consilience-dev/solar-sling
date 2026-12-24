import { momentum } from '@/sim';
import type { Giant, GiantKind } from '../giants';
import { flight } from './fly';

type Rock = momentum.FlightLeg['rocks'][number];
interface Place {
  x: number;
  y: number;
  z: number;
}

const ball = (x: number, y: number, z: number, radius: number): Rock => ({
  ...{ x, y, z, radius },
  ...{ vx: 0, vy: 0, vz: 0 },
});

/** The balls of each kind, as the courses place them, for a body of size `r` that leans by `lean`. */
const BALLS: Record<GiantKind, readonly [along: number, radius: number][]> = {
  long: [
    [-1.1, 0.62],
    [-0.35, 0.75],
    [0.4, 0.7],
    [1.15, 0.5],
  ],
  split: [
    [-0.75, 0.75],
    [0.85, 0.65],
  ],
  rubble: [[0, 1]],
};
const rocksOf = (kind: GiantKind, { x, y, z }: Place, r: number, lean: number): Rock[] =>
  BALLS[kind].map(([along, radius]) =>
    ball(
      x + r * along * Math.cos(lean),
      y + r * along * Math.sin(lean),
      z + 0.12 * r * Math.sin(5 * along),
      r * radius,
    ),
  );

/** The usual simple course with these bodies in it and no rocks beside them. */
function course(...bodies: [GiantKind, Place, number, number][]): momentum.FlightLeg {
  const rocks: Rock[] = [];
  const giants: Giant[] = [];
  for (const [kind, at, r, lean] of bodies) {
    const more = rocksOf(kind, at, r, lean);
    giants.push({ kind, rocks: more.map((_, i) => rocks.length + i) });
    rocks.push(...more);
  }
  return { ...momentum.makeLeg(3), rocks, ...{ giants } };
}

const alone = (kind: GiantKind, r: number, lean: number) =>
  flight(`giant-${kind}`, {
    ...{ seconds: 0.5, camera: 'free' },
    leg: course([kind, { x: 0, y: 40, z: 1500 }, r, lean]),
  });

export default [
  alone('long', 330, 0.5),
  alone('split', 330, -0.4),
  alone('rubble', 260, 0),
  flight('giants', {
    ...{ seconds: 0.5, camera: 'free' },
    leg: course(
      ['long', { x: -1050, y: 260, z: 1700 }, 260, 0.9],
      ['split', { x: 950, y: -120, z: 1900 }, 260, -0.5],
      ['rubble', { x: 260, y: 420, z: 2400 }, 240, 0],
    ),
  }),
];
