import type { momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';

type Vec = [x: number, y: number, z: number];

/**
 * Seen from the middle of the star: +z is the way the ship comes in. The whirlpool is tilted, so that it is low where
 * the river comes in on the left and high on the right, where the way out leaves it. 1 cu is 25 km.
 */
const TUNING = {
  /** Where the ship enters. The course is moved so that this is its origin, as in every course. */
  start: [-720, -260, -1700] as Vec,
  /** A white dwarf at its true size and weight: the Earth's size and the Sun's mass. */
  star: {
    radius: 240,
    pull: 147,
    fade: 1200,
    reach: 2000,
    /** Throws a ship that touches it clear of the strong pull, cu/s. */
    shove: 270,
  },
  /** One pass at 550 cu/s, 60 cu over the star, gathers all of it. */
  light: { at: 300, rate: 0.72 },
  /**
   * The safe road, first part. With thrust held a ship settles below 190 cu/s in it.
   */
  river: {
    line: [
      [-720, -260, -1900],
      [-720, -260, -1200],
      [-727, -265, -649],
      [-690, -251, -197],
      [-629, -229, 118],
      [-500, -182, 373],
    ] as Vec[],
    flow: [110, 110, 170, 170, 170, 170],
    radius: 140,
    gas: { drag: 2, pull: 300, fuel: 2, edge: 70 },
  },
  whirlpool: {
    normal: [-0.342, 0.9397, 0] as Vec,
    inner: 290,
    outer: 450,
    half: 60,
    /** Round at the speed of an orbit, and slowly inward as far as the shelf, where the pull is half an engine. */
    rounds: [
      { at: 300, round: 168, inward: -20 },
      { at: 376, round: 150, inward: 0 },
      { at: 420, round: 142, inward: 25 },
      { at: 600, round: 119, inward: 25 },
      { at: 860, round: 99, inward: 25 },
    ],
    /** Thinner than the river: against thicker gas no engine gets out of it on the side where it comes back. */
    gas: { drag: 0.7, pull: 220, fuel: 2, edge: 30 },
  },
  /**
   * A stream that the star throws off over its top, faster than the engine. Whoever comes over the star and meets it leaves
   * at speed. It ends above the gate, and who does not turn in time has to come back.
   */
  arch: {
    line: [
      [-230, 350, -200],
      [0, 480, 150],
      [470, 674, 456],
      [1128, 846, 886],
      [1880, 974, 1376],
    ] as Vec[],
    flow: [600, 640, 640, 640, 640],
    radius: 120,
    gas: { drag: 1.4, pull: 320, fuel: 2, edge: 50 },
  },
  /** The same for the long way round: it leaves the star on the far side, over the safe road. */
  tail: {
    line: [
      [-330, 90, 180],
      [-120, 160, 420],
      [380, 434, 659],
      [1080, 718, 994],
      [1880, 974, 1376],
    ] as Vec[],
    flow: [600, 720, 720, 720, 720],
    radius: 160,
    gas: { drag: 1.4, pull: 320, fuel: 2, edge: 50 },
  },
  /** The safe road, last part: it takes whoever drifts round out of the whirlpool on the far side, and to the gate. */
  plume: {
    line: [
      [-500, -182, 373],
      [-305, -111, 563],
      [-22, -8, 680],
      [420, 165, 790],
    ] as Vec[],
    flow: [170, 170, 170, 170, 130],
    radius: 200,
    /** It ends so far aside of the gate's middle, away from the star, whose pull has moved a drifting ship the other way, cu. */
    aside: [-52, 0, 73] as Vec,
    /** It goes on so far past the gate, so that a ship which only drifts is carried through, cu. */
    past: 70,
    gas: { drag: 2, pull: 300, fuel: 2, edge: 90 },
  },
  /**
   * Gas behind the gate, which drifts back to it. It begins `from` cu behind it, returns whoever shot
   * past, and costs nobody anything who went through.
   */
  harbour: {
    from: 90,
    long: 380,
    flow: 70,
    radius: 420,
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 120 },
  },
  /**
   * It faces the next star, and stands beyond this one, so that nobody sees it from the start and every way bends round
   * the star.
   */
  gate: { at: [2350, 930, 1720] as Vec, along: [0.76, 0.3, 0.57] as Vec, radius: 190 },
  /**
   * The big rocks to find the way by. They stand still, off the gas, each where the way bends or a short cut would be,
   * and what lies behind one gets no light.
   */
  giants: [
    // In front of the star, where the short way goes: it stands in the way and in the light.
    { kind: 'split', at: [760, 450, -20], radius: 210, along: [0.2, 0.5, -0.84] },
    // Low on the right of the way in, and high on its left.
    { kind: 'rubble', at: [40, -760, -1450], radius: 180, along: [1, 0, 0] },
    { kind: 'long', at: [-1400, 260, -900], radius: 260, along: [0.2, 0.95, 0.25] },
    // Beyond the star, where a wide turn goes.
    { kind: 'rubble', at: [-350, -650, 1350], radius: 300, along: [1, 0, 0] },
    // Beside the gate.
    { kind: 'long', at: [2600, 420, 950], radius: 180, along: [0.5, 0.3, -0.8] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /** The careful pilot's 34 s and a quarter more, s. */
  par: 43,
  /** The safe way as the ship's computer draws it, round the far side of the star where the gas goes. */
  guide: [
    [-720, -260, -1450],
    [-720, -260, -1200],
    [-724, -262, -924],
    [-727, -265, -649],
    [-708, -258, -423],
    [-690, -251, -197],
    [-629, -229, 118],
    [-500, -182, 373],
    [-305, -111, 563],
    [-22, -8, 680],
    [199, 78, 735],
    [420, 165, 790],
    [701, 280, 934],
    [983, 395, 1078],
    [1264, 510, 1222],
    [1545, 625, 1365],
    [1827, 740, 1509],
    [2108, 855, 1653],
  ] as Vec[],
  /**
   * How the game's own four fly it: three on the way behind the star, each with a surer hand than the one before, and
   * the first from buoy to buoy. There are quicker ways, which are for people to find.
   */
  lines: {
    legend: {
      first: [-330, 120, 100] as Vec,
      second: [-60, 220, 380] as Vec,
      speeds: [520, 420, 600],
      delay: 0,
    },
    ace: {
      first: [-330, 120, 100] as Vec,
      second: [-60, 220, 380] as Vec,
      speeds: [260, 210, 300],
      delay: 0.1,
    },
    pilot: {
      first: [-300, 40, -60] as Vec,
      second: [-100, 180, 360] as Vec,
      speeds: [225, 171, 270],
      delay: 0.1,
    },
    cadet: { speed: 300, delay: 0.25, room: 150 },
  },
  /** Room round everything before the current carries a ship back in, cu. */
  room: 900,
};

type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;
type Point = momentum.FlightPickup;

export interface LighthouseMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the system. */
  version: number;
  destination: Ring & { name: string; isShut: true };
  bounds: momentum.FlightBounds;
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
  const { start, star, light, river, whirlpool, arch, tail, plume, harbour, gate, giants, room } =
    TUNING;
  const middle = place([0, 0, 0]);
  const normal = unit(gate.along);
  const end = place(gate.at);
  /** So far past the gate. The round ends of the gas reach just up to it. */
  const beyond = (far: number): Point => ({
    x: end.x + normal[0] * far,
    y: end.y + normal[1] * far,
    z: end.z + normal[2] * far,
  });
  const before = beyond(plume.past - plume.radius);
  const [ax, ay, az] = plume.aside;
  const last = { x: before.x + ax, y: before.y + ay, z: before.z + az };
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
    version: 2,
    seed: 0,
    length: middle.z,
    lineLength: length(start) + length(gate.at),
    par: TUNING.par,
    guide: [...TUNING.guide.map(place), { ...end }],
    isSafe: true,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    gates: [{ ...middle, radius: star.radius, light: { ...light } }],
    destination: { ...end, radius: gate.radius, normal, name: 'The Lighthouse', isShut: true },
    rocks,
    giants: shapes,
    landmark: { ...middle, radius: star.radius, kind: 'star', look: 'dwarf', rock: 0 },
    wisps: [],
    orbs: [],
    pulls: [{ ...middle, pull: star.pull, near: star.radius, fade: star.fade, reach: star.reach }],
    mist: [
      {
        ...river.gas,
        tube: { line: river.line.map(place), radius: river.radius },
        flow: [...river.flow],
      },
      {
        ...gas,
        disc: {
          ...middle,
          ...disc,
          normal: unit(tilt),
          rounds: disc.rounds.map((r) => ({ ...r })),
        },
      },
      ...[arch, tail].map((stream) => ({
        ...stream.gas,
        tube: { line: stream.line.map(place), radius: stream.radius },
        flow: [...stream.flow],
      })),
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
    ],
  };
}

/** What `momentum.linePilot` flies for each of the four ghosts, from the slowest to the quickest. */
export function lighthouseLines(): Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line> {
  const { guide, destination: gate } = makeLighthouse();
  const { x, y, z } = gate;
  const line = (who: 'pilot' | 'ace' | 'legend'): momentum.Line => {
    const { first, second, speeds, delay } = TUNING.lines[who];
    const places = [place(first), place(second), { x, y, z }];
    return { delay, stops: places.map((p, i) => ({ ...p, speed: speeds[i]! })) };
  };
  const { speed, delay, room } = TUNING.lines.cadet;
  return {
    cadet: { delay, room, stops: guide.map((p) => ({ ...p, speed })) },
    pilot: line('pilot'),
    ace: line('ace'),
    legend: line('legend'),
  };
}
