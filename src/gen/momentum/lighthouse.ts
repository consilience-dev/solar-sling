import type { momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';

type Vec = [x: number, y: number, z: number];

/**
 * Seen from the middle of the star: +z is the way the ship comes in. The disc of gas round the star is tilted, so that it
 * is low on the left, where the road comes in, and high on the right, where the gate is. 1 cu is 25 km.
 */
const TUNING = {
  /**
   * Where the ship arrives when the pilot leaves it to the computer: in clear space, with the road of gas ahead. The course
   * is moved so that this is its origin, as in every course. It is 1,200 cu before the surface of the star, because the
   * drive cannot be aimed nearer to anything solid.
   */
  start: [-357, -130, -1440] as Vec,
  /**
   * A pilot who chooses picks the side of the star on which to arrive, always so far from the line through its middle, cu.
   * Nearer than 470 cu its pull takes a ship that nobody flies, and beyond 700 some of them never see the gate.
   */
  arrival: 650,
  /** A white dwarf at its true size and weight: the Earth's size and the Sun's mass. */
  star: {
    radius: 240,
    pull: 147,
    fade: 1200,
    reach: 2000,
    /** Throws a ship that touches it clear of the strong pull, cu/s. */
    shove: 270,
  },
  /**
   * The quickest way past gathers all that the gate asks for and hardly more. Who wants more goes closer, or stays.
   */
  light: { at: 300, rate: 0.53 },
  /**
   * The safe road, first part: in on the left, dead ahead, outside the whirlpool. Its hold is weaker than the engine. So it
   * takes a ship that drifts, and one that flies goes through it.
   */
  mouth: {
    line: [
      [-357, -130, -900],
      [-357, -130, -770],
      [-470, -171, -640],
      [-540, -197, -232],
      [-579, -211, 65],
    ] as Vec[],
    flow: [120, 120, 150, 150, 150],
    radius: 140,
    gas: { drag: 2, pull: 110, fuel: 2, edge: 40 },
  },
  /** The second part, round behind the star, holds everybody. */
  river: {
    line: [
      [-579, -211, 65],
      [-483, -176, 347],
      [-274, -100, 547],
    ] as Vec[],
    flow: [150, 150, 150],
    radius: 140,
    gas: { drag: 2, pull: 300, fuel: 2, edge: 70 },
  },
  /** It goes round the star at the speed of an orbit, toward the gate, and is no wider than the road leaves it. */
  whirlpool: {
    normal: [-0.342, 0.9397, 0] as Vec,
    inner: 290,
    outer: 400,
    half: 60,
    rounds: [
      { at: 300, round: 168, inward: -20 },
      { at: 376, round: 150, inward: 0 },
      { at: 420, round: 142, inward: 25 },
    ],
    gas: { drag: 0.4, pull: 220, fuel: 2, edge: 30 },
  },
  /** The safe road, last part: it leaves the star on the far side and goes to the gate. */
  plume: {
    line: [
      [-274, -100, 547],
      [0, 0, 620],
      [270, 98, 550],
      [764, 278, 359],
    ] as Vec[],
    flow: [150, 150, 150, 150, 130],
    radius: 180,
    /** It ends so far aside of the gate's middle: a ship that drifts cuts the last bend, cu. */
    aside: 140,
    /** It goes on so far past the gate, so that a ship which only drifts is carried through, cu. */
    past: 30,
    gas: { drag: 2, pull: 300, fuel: 2, edge: 90 },
  },
  /**
   * Gas behind the gate, which drifts back to it. It begins `from` cu behind it, returns whoever shot
   * past, and costs nobody anything who went through.
   */
  harbour: {
    from: 60,
    long: 380,
    flow: 120,
    radius: 260,
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 120 },
  },
  /**
   * More of it round the harbour, as a wide flat ring that drifts in to its middle: whoever misses the gate by far is
   * brought back too. Like the harbour it lies behind the gate, where nobody has to go.
   */
  net: {
    outer: 1700,
    half: 330,
    rounds: [
      { at: 0, round: 0, inward: 0 },
      { at: 200, round: 0, inward: 120 },
      { at: 500, round: 0, inward: 260 },
      { at: 1700, round: 0, inward: 300 },
    ],
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 80 },
  },
  /**
   * Square to the way in and a thousand cu from the light, on the side that the whirlpool turns to. So a sling round the
   * star throws the ship at it, and whoever flies straight at it stays too far from the star to open it.
   */
  gate: { at: [1259, 458, 0] as Vec, along: [0.9397, 0.342, 0.0] as Vec, radius: 190 },
  /**
   * The big rocks to find the way by. They stand still behind the star and the gate, so that the ship never arrives close
   * to one, and what lies behind one gets no light.
   */
  giants: [
    { kind: 'split', at: [-115, -414, 1500], radius: 210, along: [0.2, 0.5, -0.84] },
    { kind: 'rubble', at: [661, -355, 1350], radius: 180, along: [1, 0, 0] },
    { kind: 'long', at: [446, 822, 1500], radius: 260, along: [0.2, 0.95, 0.25] },
    { kind: 'rubble', at: [-948, -26, 2000], radius: 300, along: [1, 0, 0] },
    // Behind the gate.
    { kind: 'long', at: [2721, 1150, 300], radius: 200, along: [0.5, 0.3, -0.8] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /** The careful pilot's time and a quarter more, s. */
  par: 30,
  /** The safe way as the ship's computer draws it, round the far side of the star where the gas goes. */
  guide: [
    [-357, -130, -1240],
    [-357, -130, -900],
    [-357, -130, -770],
    [-470, -171, -640],
    [-505, -184, -436],
    [-540, -197, -232],
    [-579, -211, 65],
    [-483, -176, 347],
    [-274, -100, 547],
    [0, 0, 620],
    [270, 98, 550],
    [517, 188, 454],
    [764, 278, 359],
    [1012, 368, 180],
  ] as Vec[],
  /**
   * How the game's own four fly it. The two quickest swing on the sling before the star and pass its near face, one goes
   * over it with stick and thrust, and the first flies from buoy to buoy. There are quicker ways, for people to find.
   */
  lines: {
    legend: {
      by: [
        { to: [-129, -42, -493] as Vec, speed: 539, sling: true },
        { to: [218, 66, -285] as Vec, speed: 520, sling: false },
      ],
      out: 484,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-126, -51, -570] as Vec, speed: 472, sling: true },
        { to: [268, 95, -206] as Vec, speed: 448, sling: false },
      ],
      out: 438,
      delay: 0.1,
    },
    pilot: {
      by: [
        { to: [-307, 191, -260] as Vec, speed: 303, sling: false },
        { to: [-114, 283, -43] as Vec, speed: 193, sling: false },
      ],
      out: 511,
      delay: 0.1,
    },
    cadet: { speed: 300, delay: 0.25, room: 150 },
  },
  /** And in a race of systems, where more light makes the next crossing shorter: along the face of the star, and for longer. */
  raceLines: {
    legend: {
      by: [
        { to: [-313, 22, -383] as Vec, speed: 424, sling: false },
        { to: [16, 127, 15] as Vec, speed: 550, sling: true },
      ],
      out: 565,
      delay: 0,
    },
    ace: {
      by: [{ to: [-327, -115, -250] as Vec, speed: 383, sling: false }],
      out: 450,
      delay: 0.1,
    },
    pilot: {
      by: [{ to: [-302, -116, -178] as Vec, speed: 330, sling: false }],
      out: 330,
      delay: 0.1,
    },
  },
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;
type Point = momentum.FlightPickup;

/**
 * A flat disc before a star, square to the way in, where a ship that comes out of a crossing arrives. The pilot picks a
 * place on it, no nearer to its middle than `least`, and flies in along `course`. The computer's own place may be nearer.
 */
export interface ArrivalDisc {
  /** The middle of the star, and how far before it the disc is, cu. */
  middle: Vec;
  before: number;
  /** The farthest place from the middle of the disc, cu. */
  radius: number;
  /** The nearest, if not the middle itself. The same as `radius` where the pilot chooses only the side. */
  least?: number;
  /** The sides that a pilot may choose, from and to, in degrees up from the right as the pilot sees it. Without it, all. */
  sides?: [from: number, to: number][];
  /** The way the ship flies in, and its roof: unit vectors, square to each other. */
  course: Vec;
  up: Vec;
  /** The computer's own place, in shares of the radius: right of the star and above it as the incoming pilot sees it. */
  own: { right: number; up: number };
}

export interface LighthouseMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the system. */
  version: number;
  destination: Ring & { name: string; isShut: true };
  bounds: momentum.FlightBounds;
  /** Where a ship that comes out of a crossing may arrive. */
  arrival: ArrivalDisc;
  /** The star, which is also the rock at `landmark.rock` and what `gates` asks for. */
  landmark: Point & { radius: number; kind: 'star'; look: 'dwarf'; rock: number };
  giants: Giant[];
  par: number;
  /** Places for the buoys of the ship's computer, from the start to the gate: a safe way and never the quickest. */
  guide: Point[];
  /** From the start past the star to the gate, straight, cu. */
  lineLength: number;
}

const place = ([x, y, z]: Vec): Point => ({
  x: x - TUNING.start[0],
  y: y - TUNING.start[1],
  z: z - TUNING.start[2],
});
const length = ([x, y, z]: Vec): number => Math.sqrt(x * x + y * y + z * z);
const unit = (v: Vec): Vec => {
  const long = length(v);
  return [v[0] / long, v[1] / long, v[2] / long];
};
const still = { vx: 0, vy: 0, vz: 0 };

/**
 * An open system: a start, a white dwarf and a gate, and no way that is drawn for the pilot. The gate opens once the
 * ship has gathered enough of the star's light, which falls with the square of distance. A road of gas goes all the way
 * for somebody who has never flown. Everything else is clear space, where the star bends the way of a ship that is
 * slow or close. It is a fixed place, so it takes no seed.
 */
export function makeLighthouse(): LighthouseMap {
  const {
    start,
    arrival,
    star,
    light,
    mouth,
    river,
    whirlpool,
    net,
    plume,
    harbour,
    gate,
    giants,
    room,
  } = TUNING;
  const middle = place([0, 0, 0]);
  const normal = unit(gate.along);
  const end = place(gate.at);
  /** So far past the gate. The round ends of the gas reach just up to it. */
  const beyond = (by: number): Point => ({
    x: end.x + normal[0] * by,
    y: end.y + normal[1] * by,
    z: end.z + normal[2] * by,
  });
  const last = beyond(plume.past - plume.radius);
  last.z += plume.aside;
  const { gas, normal: tilt, ...disc } = whirlpool;
  const rocks = [
    { ...middle, radius: star.radius, ...still, shove: star.shove },
  ] as momentum.FlightRock[];
  const shapes = giants.map(({ kind, at, radius, along }): Giant => {
    const balls = giantRocks(kind, place(at), radius, unit(along));
    const first = rocks.length;
    rocks.push(...balls);
    return { kind, rocks: balls.map((_, i) => first + i) };
  });
  const span = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = [place(start), middle, end].map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  return {
    id: 'lighthouse',
    version: 4,
    seed: 0,
    length: middle.z,
    lineLength: length(start) + length(gate.at),
    par: TUNING.par,
    guide: [...TUNING.guide.map(place), { ...end }],
    isSafe: true,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    arrival: {
      middle: [middle.x, middle.y, middle.z],
      before: -start[2],
      least: arrival,
      radius: arrival,
      course: [0, 0, 1],
      up: [0, 1, 0],
      own: { right: start[0] / arrival, up: start[1] / arrival },
    },
    gates: [{ ...middle, radius: star.radius, light: { ...light } }],
    destination: { ...end, radius: gate.radius, normal, name: 'The Lighthouse', isShut: true },
    rocks,
    giants: shapes,
    landmark: { ...middle, radius: star.radius, kind: 'star', look: 'dwarf', rock: 0 },
    wisps: [],
    orbs: [],
    pulls: [{ ...middle, pull: star.pull, near: star.radius, fade: star.fade, reach: star.reach }],
    mist: [
      ...[mouth, river].map(({ gas: own, line, radius, flow }) => ({
        ...own,
        tube: { line: line.map(place), radius },
        flow: [...flow],
      })),
      {
        ...gas,
        disc: {
          ...middle,
          ...disc,
          normal: unit(tilt),
          rounds: disc.rounds.map((r) => ({ ...r })),
        },
      },
      {
        ...plume.gas,
        tube: {
          line: [...plume.line.map(place), last],
          radius: plume.radius,
        },
        flow: [...plume.flow],
      },
      {
        ...harbour.gas,
        tube: {
          line: [
            beyond(harbour.from + harbour.radius + harbour.long),
            beyond(harbour.from + harbour.radius),
          ],
          radius: harbour.radius,
        },
        flow: [harbour.flow, harbour.flow],
      },
      {
        ...net.gas,
        disc: {
          ...beyond(harbour.from + net.half),
          normal,
          ...{ inner: 0, outer: net.outer, half: net.half },
          rounds: net.rounds.map((r) => ({ ...r })),
        },
      },
    ],
  };
}

type Lines = Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line>;

function linesOf(all: typeof TUNING.lines | typeof TUNING.raceLines): Lines {
  const { guide, destination: gate } = makeLighthouse();
  const { x, y, z } = gate;
  const line = (who: 'pilot' | 'ace' | 'legend'): momentum.Line => {
    const { by, out, delay } = all[who];
    const stops = by.map(({ to, speed, sling }) => ({ ...place(to), speed, sling }));
    return { delay, stops: [...stops, { x, y, z, speed: out }] };
  };
  const { speed, delay, room } = TUNING.lines.cadet;
  return {
    cadet: { delay, room, stops: guide.map((p) => ({ ...p, speed })) },
    pilot: line('pilot'),
    ace: line('ace'),
    legend: line('legend'),
  };
}

/** The quickest ways to the gate of the game's own four, each as well as it flies. */
export const lighthouseLines = (): Lines => linesOf(TUNING.lines);

/** Their best ways in a race of systems, by the ship's clock over the system and the crossing after it. */
export const lighthouseRaceLines = (): Lines => linesOf(TUNING.raceLines);
