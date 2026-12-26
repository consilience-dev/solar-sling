import type { momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';

type Vec = [x: number, y: number, z: number];

/**
 * In cu. The ship starts at the origin and looks along +z at the station, with the asteroids to its right and the hull to
 * its left. The star is a thousand times as wide as a ship and more, and so far away that it is a small sun from there.
 */
const TUNING = {
  /** It pulls at its face as the star of the Lighthouse does, and throws off a ship that touches it as that does. */
  star: {
    ...{ at: [-60_000, 23_000, 165_000] as Vec, radius: 6000 },
    ...{ pull: 70, fade: 18_000, reach: 30_000, shove: 270 },
  },
  /** Its light only says to the rules which body can be held. */
  light: { at: 300, rate: 0.53 },
  /** Something large to circle, far from any pull. */
  station: { at: [120, -20, 850] as Vec, radius: 130 },
  /** An asteroid never gives way here, and pushes a ship off this fast at least, cu/s, as every rock does. */
  solid: 50,
  giants: [
    { kind: 'long', at: [1500, 60, 1200], radius: 230, along: [0.2, 0.35, 0.91] },
    { kind: 'split', at: [1950, -260, 420], radius: 190, along: [0.3, 0.9, -0.3] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /** Single ones round them, with room to fly between. */
  rocks: [
    [1080, -90, 520, 95],
    [1220, 210, 800, 60],
    [1160, -170, 1080, 70],
    [1650, 330, 640, 85],
    [1900, 160, 1500, 120],
    [1300, 330, 1560, 75],
    [2220, 240, 900, 110],
  ] as [number, number, number, number][],
  /** Small enough to burst on a dodge. */
  small: [
    [1100, 40, 240, 22],
    [1190, 60, 330, 18],
    [1290, 20, 430, 26],
    [1400, 90, 560, 20],
  ] as [number, number, number, number][],
  /** A long flat piece of hull, for landing on and gliding along. */
  hull: { at: [-1100, -160, 900] as Vec, length: 1600, width: 340 },
  /** Room round everything before a current carries a ship back in. */
  room: 20_000,
  /** The rules want somewhere to arrive. This is far beyond where anybody can fly. */
  nowhere: 1e6,
};

export interface PracticeMap extends momentum.FlightLeg {
  giants: Giant[];
  landmark: {
    x: number;
    y: number;
    z: number;
    radius: number;
    kind: 'star';
    isBare: true;
    rock: 0;
  };
  station: { x: number; y: number; z: number; radius: number; kind: 'station'; rock: number };
  surfaces: momentum.FlightSurface[];
  bounds: momentum.FlightBounds;
}

const point = ([x, y, z]: Vec) => ({ x, y, z });
const still = { vx: 0, vy: 0, vz: 0 };

/**
 * One star, some asteroids and a piece of hull, with nothing to do and nothing that flows. `seen` is the same place for
 * the picture: there the star is no goal, so no marks lead to it.
 */
export function makePractice(): { flown: PracticeMap; seen: PracticeMap } {
  const { station, star, light, solid, giants, rocks: single, small, hull, room, nowhere } = TUNING;
  const middle = point(star.at);
  const rocks: momentum.FlightRock[] = [
    { ...middle, ...still, radius: star.radius, shove: star.shove },
  ];
  const shapes = giants.map(({ kind, at, radius, along }): Giant => {
    const size = Math.sqrt(along.reduce((sum, v) => sum + v * v, 0));
    const way: Vec = [along[0] / size, along[1] / size, along[2] / size];
    const first = rocks.length;
    const balls = giantRocks(kind, point(at), radius, way);
    rocks.push(...balls.map((ball) => ({ ...ball, shove: solid })));
    return { kind, rocks: balls.map((_, i) => first + i) };
  });
  for (const [x, y, z, radius] of single) rocks.push({ x, y, z, radius, ...still, shove: solid });
  for (const [x, y, z, radius] of small) rocks.push({ x, y, z, radius, ...still });
  const port = { ...point(station.at), radius: station.radius };
  const berth = rocks.push({ ...port, ...still, shove: solid }) - 1;
  const span = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = [0, point(hull.at)[axis], ...rocks.map((rock) => rock[axis])];
    return [Math.min(...all) - star.radius - room, Math.max(...all) + star.radius + room];
  };
  const seen: PracticeMap = {
    ...{ seed: 1, length: star.at[2] },
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    ...{ rocks, giants: shapes, wisps: [], orbs: [], gates: [] },
    landmark: { ...middle, radius: star.radius, kind: 'star', isBare: true, rock: 0 },
    station: { ...port, kind: 'station', rock: berth },
    pulls: [{ ...middle, pull: star.pull, near: star.radius, fade: star.fade, reach: star.reach }],
    surfaces: [
      {
        ...point(hull.at),
        ...{ normal: [0, 1, 0], along: [0, 0, 1], length: hull.length, width: hull.width },
      },
    ],
    destination: { x: 0, y: 0, z: nowhere, radius: 1, name: '' },
  };
  return {
    seen,
    flown: {
      ...seen,
      isSafe: true,
      gates: [{ ...middle, radius: star.radius, light: { ...light } }],
      // The sling finds the axis of a star's magnet by the plane of its gas. There is none here, only its plane.
      mist: [
        {
          ...{ drag: 0, pull: 0, fuel: 0, edge: 1 },
          disc: {
            ...{ ...middle, normal: [0, 1, 0], inner: 0, outer: 0, half: 0 },
            rounds: [{ at: 0, round: 0, inward: 0 }],
          },
        },
      ],
    },
  };
}
