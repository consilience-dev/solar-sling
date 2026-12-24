import type { momentum } from '@/sim';
import { across, cross, minus, plus, times, unit, type Vec } from './maths';
import type { Track } from './track';

/**
 * A map to check the report with: a star, a gate, and a wall right through the star that has one hole. All ways to the
 * light and on to the gate lead through that hole, so there is one route to be found.
 */
const TUNING = {
  star: { radius: 150, pull: 80, fade: 500, reach: 800, shove: 200 },
  light: { at: 250, rate: 0.9 },
  /** Seen from the star. */
  start: [0, 0, -1300] as Vec,
  gate: { at: [1300, 0, 0] as Vec, radius: 150 },
  /** The hole begins so far over the star's surface, on the inside of the bend, and is so wide and high, cu. */
  hole: { from: 40, size: 100 },
  /** How far the wall reaches, cu: past the edge of the map. */
  wall: 4000,
  room: 700,
};

export function makeOneWay(): Track {
  const { star, light, start, gate, hole, wall, room } = TUNING;
  const middle = minus([0, 0, 0], start);
  const place = (v: Vec): momentum.FlightPickup => {
    const [x, y, z] = plus(middle, v);
    return { x, y, z };
  };
  const on = unit(minus(gate.at, start));
  const inside = unit(across(start, on));
  const up = cross(on, inside);
  const near = star.radius + hole.from;
  /** A piece of the wall, between two places along `inside` and two along `up`. */
  const piece = (from: number, to: number, low: number, high: number): momentum.FlightSurface => ({
    ...place(plus(times(inside, (from + to) / 2), up, (low + high) / 2)),
    normal: on,
    along: inside,
    length: to - from,
    width: high - low,
  });
  const half = hole.size / 2;
  const span = (i: 0 | 1 | 2): [number, number] => {
    const all = [0, middle[i], middle[i] + gate.at[i]];
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const still = { vx: 0, vy: 0, vz: 0 };
  const sun = place([0, 0, 0]);
  return {
    id: 'one-way',
    version: 1,
    seed: 0,
    length: middle[2],
    isSafe: true,
    bounds: { x: span(0), y: span(1), z: span(2) },
    gates: [{ ...sun, radius: star.radius, light: { ...light } }],
    destination: {
      ...place(gate.at),
      radius: gate.radius,
      normal: [1, 0, 0],
      name: 'One way',
      isShut: true,
    },
    rocks: [{ ...sun, radius: star.radius, ...still, shove: star.shove }],
    wisps: [],
    orbs: [],
    pulls: [{ ...sun, pull: star.pull, near: star.radius, fade: star.fade, reach: star.reach }],
    surfaces: [
      piece(-wall, near, -wall, wall),
      piece(near + hole.size, wall, -wall, wall),
      piece(near, near + hole.size, half, wall),
      piece(near, near + hole.size, -wall, -half),
    ],
  };
}
