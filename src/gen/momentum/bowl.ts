import { cos, PI, sin } from '@/core/dmath';
import { map, type momentum } from '@/sim';

type Vec = [x: number, y: number, z: number];

/**
 * The test places for the true catch: a white dwarf with a strong field, which is fed. Its field holds the whirlpool off
 * at a rim, and inside that lies a clear bowl. The ship comes in over the whirlpool, and the gate stands over its far
 * side. A place names its star and the rest follows from that. 1 cu is 25 km.
 */
const TUNING = {
  /** The Lighthouse's star. */
  star: { radius: 240, pull: 147, fade: 1200, reach: 2000, shove: 270 },
  /** Its light, as the Lighthouse has it. */
  light: { at: 300, rate: 0.53 },
  /** The field over its poles, T, on the axis of the whirlpool, and how the gas lies: the sheet's numbers. */
  tesla: 10,
  gas: { outer: 3600, slim: 40, middle: 2e-3, haze: 1e-10 },
  par: 9,
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

interface Place {
  name: string;
  /** How far from the axis the field stops the gas, cu: the more the star is fed, the nearer. And its turn, s. */
  rim: number;
  spin: number;
  /** So many times the light that the gate of the Lighthouse asks for is a full charge here, where the caps shine too. */
  asks: number;
  /**
   * The ship comes in at this speed, cu/s, down onto the plane at this angle, degrees, with the middle of the star so far
   * ahead and aside, cu. Hands off, the pull of the star takes it close over the face, but its way crosses the plane so many cu
   * before the star and it falls out of the groove: it has to be levelled. A short pull anywhere within a second does it.
   */
  start: { speed: number; down: number; far: number; aside: number; before: number };
  /** From the middle of the star: across the way in, along it, and over the plane. The way out faces across. */
  gate: { across: number; along: number; high: number; radius: number };
}

export type BowlId = 'bowl' | 'furnace';

const PLACES: Readonly<Record<BowlId, Place>> = {
  bowl: {
    ...{ name: 'The Bowl', rim: 640, spin: 45, asks: 2.8 },
    start: { speed: 600, down: 7, far: 1800, aside: 322, before: 100 },
    gate: { across: 1250, along: 400, high: 290, radius: 210 },
  },
  /** Fed harder: the bowl is smaller, and its caps are far brighter than the star. */
  furnace: {
    ...{ name: 'The Furnace', rim: 490, spin: 30, asks: 7.3 },
    start: { speed: 600, down: 8, far: 1800, aside: 322, before: 60 },
    gate: { across: 1250, along: 400, high: 290, radius: 210 },
  },
};

export interface BowlMap extends momentum.FlightLeg {
  id: BowlId;
  version: number;
  whirlpool: map.Whirlpool;
  landmark: momentum.FlightPickup & { radius: number; kind: 'star'; look: 'dwarf'; rock: number };
}

/** A fixed place, so it takes no seed. */
export function makeBowl(id: BowlId = 'bowl'): BowlMap {
  const { star, light, tesla, gas, room } = TUNING;
  const { name, rim, spin, asks, start, gate } = PLACES[id];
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
    id,
    version: id === 'bowl' ? 4 : 1,
    seed: 0,
    length: start.far,
    par: TUNING.par,
    isSafe: true,
    entrySpeed: start.speed,
    bounds: { x: span(0), y: span(1), z: span(2) },
    gates: [{ ...heart, radius, light: { at: light.at, rate: light.rate / asks } }],
    destination: {
      ...point(end),
      radius: gate.radius,
      normal: [1, 0, 0],
      name,
      isShut: true,
    },
    rocks: [{ ...heart, radius, vx: 0, vy: 0, vz: 0, shove: star.shove }],
    landmark: { ...heart, radius, kind: 'star', look: 'dwarf', rock: 0 },
    wisps: [],
    orbs: [],
    pulls: [{ ...heart, pull: star.pull, near: radius, fade: star.fade, reach: star.reach }],
    whirlpool: map.fedStar({
      ...{ ...heart, normal, radius, mass: star.pull * radius * radius },
      ...{ tesla, rim, spin, ...gas },
    }),
  };
}
