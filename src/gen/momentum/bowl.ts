import { cos, PI, sin } from '@/core/dmath';
import type { map, momentum } from '@/sim';

type Vec = [x: number, y: number, z: number];

/**
 * The test place for the true catch: a white dwarf with a strong field, which is fed. Its field holds the whirlpool off
 * at a rim, and inside that lies a clear bowl. The ship comes in over the whirlpool, and the gate stands over its far
 * side. 1 cu is 25 km.
 */
const TUNING = {
  /** The Lighthouse's star. */
  star: { radius: 240, pull: 147, fade: 1200, reach: 2000, shove: 270 },
  light: { at: 300, rate: 0.53 },
  /** The field over its poles, T, on the axis of the whirlpool, and how the gas lies: the sheet's numbers. */
  tesla: 10,
  whirlpool: { rim: 640, outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
  /** Where the star's gas runs down the field to its face: the middle of a bright band, degrees from the plane. */
  caps: 52,
  /**
   * The ship comes in at this speed, cu/s, down onto the plane at this angle, degrees, with the middle of the star so far
   * ahead and aside, cu. Hands off, the pull of the star takes it close over the face, but its way crosses the plane so many cu
   * before the star and it falls out of the groove: it has to be levelled. A short pull anywhere within a second does it.
   */
  start: { speed: 600, down: 7, far: 1800, aside: 322, before: 100 },
  /** From the middle of the star: across the way in, along it, and over the plane. The way out faces across. */
  gate: { across: 1250, along: 400, high: 290, radius: 210 },
  /** s */
  par: 9,
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

export interface BowlMap extends momentum.FlightLeg {
  id: string;
  version: number;
  whirlpool: map.Whirlpool;
  /** Degrees from the plane. */
  caps: number;
  landmark: momentum.FlightPickup & { radius: number; kind: 'star'; look: 'dwarf'; rock: number };
}

/** A fixed place, so it takes no seed. */
export function makeBowl(): BowlMap {
  const { star, light, tesla, whirlpool, start, gate, room } = TUNING;
  const down = (start.down * PI) / 180;
  // The ship starts at 0 along +z, so it is the plane that is tilted. It never leans to the side.
  const normal: Vec = [0, cos(down), -sin(down)];
  const ahead: Vec = [0, sin(down), cos(down)];
  const on = start.before;
  const middle: Vec = [start.aside, ahead[1] * on, start.far - on + ahead[2] * on];
  const at = (across: number, along: number, high: number): Vec => [
    middle[0] + across,
    middle[1] + ahead[1] * along + normal[1] * high,
    middle[2] + ahead[2] * along + normal[2] * high,
  ];
  const point = ([x, y, z]: Vec): momentum.FlightPickup => ({ x, y, z });
  const heart = point(middle);
  const end = at(gate.across, gate.along, gate.high);
  const span = (axis: 0 | 1 | 2): [number, number] => {
    const all = [0, middle[axis], end[axis]];
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const { radius } = star;
  return {
    id: 'bowl',
    version: 2,
    seed: 0,
    length: start.far,
    par: TUNING.par,
    isSafe: true,
    entrySpeed: start.speed,
    bounds: { x: span(0), y: span(1), z: span(2) },
    gates: [{ ...heart, radius, light: { ...light } }],
    destination: {
      ...point(end),
      radius: gate.radius,
      normal: [1, 0, 0],
      name: 'The Bowl',
      isShut: true,
    },
    rocks: [{ ...heart, radius, vx: 0, vy: 0, vz: 0, shove: star.shove }],
    landmark: { ...heart, radius, kind: 'star', look: 'dwarf', rock: 0 },
    wisps: [],
    orbs: [],
    pulls: [{ ...heart, pull: star.pull, near: radius, fade: star.fade, reach: star.reach }],
    whirlpool: {
      ...heart,
      normal,
      radius,
      mass: star.pull * radius * radius,
      tesla,
      ...whirlpool,
    },
    caps: TUNING.caps,
  };
}
