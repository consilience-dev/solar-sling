import type { momentum } from '@/sim';
import type { TrackOptions } from './options';

type Vec = [x: number, y: number, z: number];

/**
 * The corner, seen from the middle of its star: +z is the way the ship comes in, and the whirlpool lies in the
 * plane y = 0. Every number here was chosen by flying it with the pilots of `corner.flight.test.ts`.
 */
const TUNING = {
  /** Where the ship enters. The course is moved so that this is its origin, as in every course. */
  start: [-450, -60, -1300] as Vec,
  star: {
    radius: 70,
    /** Over two engines' worth of pull out to `near`, and a little over half an engine on the shelf. */
    pull: 280,
    near: 150,
    fade: 700,
    reach: 800,
    /** Throws a ship that touches it out to the shelf, cu/s. */
    shove: 270,
  },
  /**
   * Slow gas with a hard grip. A ship that holds thrust in it settles below 190 cu/s, slow enough to be turned
   * at the end by somebody who never thinks of the drift.
   */
  river: {
    line: [
      [-450, -60, -1450],
      [-450, -60, -850],
      [-410, -20, -400],
      [-370, 0, -100],
    ] as Vec[],
    flow: [110, 110, 110, 115],
    radius: 130,
    gas: { drag: 1.6, pull: 200, fuel: 2, edge: 60 },
  },
  whirlpool: {
    inner: 110,
    outer: 480,
    /** Ring 3 reaches 25 cu above it: a thin band to fall through at speed, without any drag. */
    half: 45,
    /**
     * Outside the shelf the gas goes round at the speed of an orbit. Inside, it goes faster than that, so the
     * lane near the star pays, and it creeps outward, so only a pilot who pushes toward the star can stay
     * there. One who coasts is carried back to the shelf. With more creep the lane pays less than 1.5 s.
     */
    rounds: [
      { at: 150, round: 252, inward: -30 },
      { at: 200, round: 243, inward: -30 },
      { at: 260, round: 192, inward: -30 },
      // The shelf, where the creep from both sides ends.
      { at: 300, round: 134, inward: 0 },
      { at: 340, round: 128, inward: 25 },
      { at: 450, round: 110, inward: 25 },
    ],
    gas: { drag: 1.6, pull: 220, fuel: 2, edge: 20 },
  },
  /**
   * A wide, slow stream from past ring 4 to the gate. It catches a ship that shot past the ring out of the thin
   * whirlpool, wherever on the lap its pilot woke up, and begins far enough off to leave a drifting ship alone.
   * An engine makes 75 cu/s against this gas, so a pilot who missed ring 4 can go back up the stream.
   */
  plume: { after: 200, flow: 55, radius: 250, gas: { drag: 1.6, pull: 200, fuel: 2, edge: 60 } },
  rings: [
    { at: [-450, -60, -850], along: [0, 0, 1], radius: 70 },
    { at: [-370, 0, -100], along: [0, 0, 1], radius: 65 },
    // Its outer half lies on the shelf, its inner edge in the fast lane.
    { at: [0, 0, 265], along: [1, 0, 0], radius: 70 },
    { at: [230, 40, -250], along: [-80, 200, -330], radius: 65 },
  ] as { at: Vec; along: Vec; radius: number }[],
  gate: { at: [150, 240, -580], along: [-80, 200, -330], radius: 110 } as {
    at: Vec;
    along: Vec;
    radius: number;
  },
  /** One charge for whoever dares to dive to 60 cu above the star. */
  orb: [130, 0, 20] as Vec,
  /** A stone just over the gas, to pass belly first. */
  stone: { at: [330, 55, 60] as Vec, radius: 25 },
  /** The careful pilot's 20.7 s and a quarter more, s. */
  par: 26,
  /** For a ship with a keel: a thinner river, so that the engine pays, and the engine pilot's time and a quarter more. */
  keel: { riverDrag: 0.96, par: 21 },
  /** Room round everything before the current carries a ship back in, cu. */
  room: 600,
};

export interface CornerMap extends momentum.FlightLeg {
  /** A track is the same every time. A flight on it can be compared with another of the same `version`. */
  id: string;
  /** Goes up with any change to the track. */
  version: number;
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: momentum.FlightBounds;
  /** The star, the one big thing to find the way by. It is also the rock at `landmark.rock`. */
  landmark: { x: number; y: number; z: number; radius: number; kind: 'star'; rock: number };
  par: number;
  /** Length of the line through all rings, cu. */
  lineLength: number;
}
type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;

const place = ([x, y, z]: Vec): momentum.FlightPickup => ({
  x: x - TUNING.start[0],
  y: y - TUNING.start[1],
  z: z - TUNING.start[2],
});

const between = (a: momentum.FlightPickup, b: momentum.FlightPickup): Vec => [
  b.x - a.x,
  b.y - a.y,
  b.z - a.z,
];

const length = ([x, y, z]: Vec): number => Math.sqrt(x * x + y * y + z * z);

function ring({ at, along, radius }: { at: Vec; along: Vec; radius: number }): Ring {
  const long = length(along);
  const normal: Vec = [along[0] / long, along[1] / long, along[2] / long];
  return { ...place(at), radius, normal };
}

/**
 * One corner with weather. A river of gas carries the ship to a star, a whirlpool round the star takes it round
 * the far side, and it climbs out to the gate. The wide lane, the shelf, is safe. The lane near the star is
 * faster and has to be held with the engine. It is a fixed track, so it takes no seed.
 */
export function makeCorner({ hasKeel = false }: TrackOptions = {}): CornerMap {
  const { star, river, whirlpool, plume, orb, stone, room, keel } = TUNING;
  const middle = place([0, 0, 0]);
  const still = { vx: 0, vy: 0, vz: 0 };
  const gates = TUNING.rings.map(ring);
  const destination = { ...ring(TUNING.gate), name: 'The Corner' };
  const stops = [place(TUNING.start), ...gates, destination];
  const span = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = [...stops, middle].map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const { inner, outer, half, rounds } = whirlpool;
  const last = gates.at(-1)!;
  const plumeTo = { x: destination.x, y: destination.y, z: destination.z };
  const climb = between(last, plumeTo);
  const share = plume.after / length(climb);
  const plumeFrom = {
    x: last.x + climb[0] * share,
    y: last.y + climb[1] * share,
    z: last.z + climb[2] * share,
  };
  return {
    id: 'corner',
    version: 2,
    seed: 0,
    length: Math.max(...stops.map((p) => p.z)),
    lineLength: stops.slice(1).reduce((sum, stop, i) => sum + length(between(stops[i]!, stop)), 0),
    par: hasKeel ? keel.par : TUNING.par,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    gates,
    destination,
    rocks: [
      { ...middle, radius: star.radius, ...still, shove: star.shove },
      { ...place(stone.at), radius: stone.radius, ...still },
    ],
    landmark: { ...middle, radius: star.radius, kind: 'star', rock: 0 },
    wisps: [],
    orbs: [place(orb)],
    pulls: [{ ...middle, pull: star.pull, near: star.near, fade: star.fade, reach: star.reach }],
    mist: [
      {
        ...river.gas,
        ...(hasKeel && { drag: keel.riverDrag }),
        tube: { line: river.line.map(place), radius: river.radius },
        flow: [...river.flow],
      },
      {
        ...whirlpool.gas,
        disc: {
          ...middle,
          normal: [0, 1, 0],
          inner,
          outer,
          half,
          rounds: rounds.map((r) => ({ ...r })),
        },
      },
      {
        ...plume.gas,
        tube: { line: [plumeFrom, plumeTo], radius: plume.radius },
        flow: [plume.flow, plume.flow],
      },
    ],
  };
}
