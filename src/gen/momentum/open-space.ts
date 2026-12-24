import type { momentum } from '@/sim';
import { GIANT_REACH, type Giant, type GiantKind, giantRocks } from './giants';
import { makeRingMap } from './rings';

const TUNING = {
  seed: 1,
  /** A long flat hull beside the way in, to glide on: its face lies this far below the start, cu. */
  hull: { x: -170, y: -90, from: 250, length: 1100, width: 260 },
  /** Two giants near the start, so that a pilot who turns round knows at once where that was. */
  giants: [
    { kind: 'split', at: { x: 430, y: 150, z: 380 }, radius: 150, along: [0, 1, 0] },
    { kind: 'rubble', at: { x: -420, y: 190, z: -260 }, radius: 120, along: [1, 0, 0] },
  ] as {
    kind: GiantKind;
    at: momentum.FlightPickup;
    radius: number;
    along: [number, number, number];
  }[],
  /** Free of other rocks round them, and over and under the hull for whoever comes in to land, cu. */
  room: 60,
  landing: 200,
  /** The model wants somewhere to arrive. This is far beyond where anybody can fly, cu. */
  nowhere: 1e6,
};

export interface OpenSpace extends momentum.FlightLeg {
  giants: Giant[];
  surfaces: momentum.FlightSurface[];
}

/** Space to try things in, with the rocks of a ring map and without its rings. `density` scales the small rocks. */
export function makeOpenSpace(density = 1): OpenSpace {
  const { seed, hull, giants, room, landing, nowhere } = TUNING;
  const { landmark, par: _, ...map } = makeRingMap(seed, { density, isGentle: true });
  const isClear = ({ x, y, z, radius }: momentum.FlightRock): boolean => {
    const isAtHull =
      Math.abs(x - hull.x) < hull.width / 2 + radius + room &&
      Math.abs(y - hull.y) < landing + radius &&
      z > hull.from - landing - radius &&
      z < hull.from + hull.length + landing + radius;
    const isAtGiant = giants.some(({ kind, at, radius: size }) => {
      const reach = GIANT_REACH[kind] * size + radius + room;
      const [dx, dy, dz] = [x - at.x, y - at.y, z - at.z];
      return dx * dx + dy * dy + dz * dz < reach * reach;
    });
    return !isAtHull && !isAtGiant;
  };
  const kept = new Set(map.giants.flatMap((g) => g.rocks));
  /** Where each rock of the ring map has gone to. */
  const moved = new Map<number, number>();
  const rocks: momentum.FlightRock[] = [];
  map.rocks.forEach((rock, i) => {
    if (!kept.has(i) && i !== landmark.rock && !isClear(rock)) return;
    moved.set(i, rocks.length);
    rocks.push(rock);
  });
  const shapes = map.giants.map((g) => ({ ...g, rocks: g.rocks.map((i) => moved.get(i)!) }));
  for (const { kind, at, radius, along } of giants) {
    const balls = giantRocks(kind, at, radius, along);
    shapes.push({ kind, rocks: balls.map((_ball, i) => rocks.length + i) });
    rocks.push(...balls);
  }
  return {
    ...map,
    ...{ landmark: { ...landmark, rock: moved.get(landmark.rock)! } },
    rocks,
    giants: shapes,
    surfaces: [
      {
        ...{ x: hull.x, y: hull.y, z: hull.from + hull.length / 2 },
        ...{ normal: [0, 1, 0], along: [0, 0, 1], length: hull.length, width: hull.width },
      },
    ],
    gates: [],
    wisps: [],
    orbs: [],
    destination: { ...map.destination, x: 0, y: 0, z: nowhere },
  };
}
