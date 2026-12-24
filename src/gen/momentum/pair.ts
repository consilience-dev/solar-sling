import { bodies, type momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';
import type { ArrivalDisc } from './lighthouse';

type Vec = [x: number, y: number, z: number];

/**
 * Seen from the point that both stars go round: +z is the way the ship comes in, the large star is on the right and the
 * small one on the left, and at the moment the first ships pass they lie along x. 1 cu is 25 km.
 */
const TUNING = {
  /** How much light counts for. The stars' own numbers say how it is shared between them. */
  charge: 1.2,
  /** The stars lie along x so many seconds into the flight. */
  level: 4,
  /** Where the ship arrives when the pilot leaves it to the computer. The course is moved so that this is its origin. */
  start: [802, -60, -1830] as Vec,
  /**
   * The pilot chooses the side of the large star on which to arrive, and always as far from the line through its middle, cu:
   * a ship that nobody flies goes past the star.
   */
  aim: [1750, 0] as [x: number, y: number],
  arrival: 950,
  /**
   * From over the star by the left to under it, degrees. On the right the star stands between the ship and the gate, and
   * the best way out takes more than 15% longer than the best from the left.
   */
  sides: [90, 270] as [from: number, to: number],
  /** The safe road: past the inner side of the large star, over the bridge of gas, and wide of the small one. */
  river: {
    line: [
      [800, -60, -1430],
      [790, 0, -1100],
      [760, 160, -700],
      [740, 330, -100],
      [780, 280, 450],
      [860, 150, 850],
    ] as Vec[],
    flow: [130, 150, 170, 170, 170, 170],
    radius: 140,
    gas: { drag: 2, pull: 300, fuel: 2, edge: 70 },
  },
  /** What the large star loses falls on the small one, and bends aside on its way because the two go round. */
  bridge: {
    line: [
      [930, 0, 0],
      [400, 0, -20],
      [-200, 0, -110],
      [-620, 0, -330],
    ] as Vec[],
    flow: [120, 220, 330, 420],
    radius: 150,
    gas: { drag: 0.3, pull: 220, fuel: 2, edge: 60 },
  },
  /** Where it strikes the small star it is flung round it. */
  whirl: {
    inner: 420,
    outer: 620,
    half: 90,
    rounds: [
      { at: 420, round: 130, inward: 0 },
      { at: 620, round: 110, inward: 20 },
    ],
    gas: { drag: 0.3, pull: 220, fuel: 2, edge: 40 },
  },
  gate: { at: [950, 80, 1200] as Vec, along: [0.1, 0, 0.995] as Vec, radius: 190 },
  /** It ends so far past the gate, cu. */
  past: 0,
  harbour: {
    from: 30,
    long: 380,
    flow: 120,
    radius: 260,
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 120 },
  },
  net: {
    outer: 2500,
    half: 330,
    rounds: [
      { at: 0, round: 0, inward: 0 },
      { at: 200, round: 0, inward: 120 },
      { at: 500, round: 0, inward: 260 },
      { at: 2500, round: 0, inward: 330 },
    ],
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 80 },
  },
  /**
   * The big rocks to find the way by: beyond the gate, and over the small star. Like the gate they stand still, while the
   * stars go round.
   */
  giants: [
    { kind: 'rubble', at: [-1250, -500, 2350], radius: 230, along: [1, 0, 0] },
    { kind: 'split', at: [200, 850, 2500], radius: 260, along: [0.7, 0.5, -0.5] },
    { kind: 'long', at: [2300, -350, 2600], radius: 300, along: [0.3, 0.9, 0.3] },
    { kind: 'long', at: [-1500, 800, -100], radius: 210, along: [0.8, 0.2, 0.55] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /**
   * How the game's own four fly it: two close round the large star, one over the gas and round the small one on the sling,
   * and the first from buoy to buoy.
   */
  lines: {
    legend: { by: [{ to: [884, -27, -907] as Vec, speed: 318, sling: false }], out: 607, delay: 0 },
    ace: {
      by: [
        { to: [77, 52, -422] as Vec, speed: 511, sling: false },
        { to: [-426, 83, 322] as Vec, speed: 515, sling: true },
      ],
      out: 690,
      delay: 0.05,
    },
    pilot: { by: [{ to: [712, 57, -725] as Vec, speed: 409, sling: false }], out: 389, delay: 0.1 },
    cadet: { speed: 240, delay: 0.25, room: 150 },
  },
  par: 34,
  room: 1000,
};

/** The star that the gate waits for. It moves, and is always where that one of `lamps` is. */
export type MovingStar = momentum.FlightGate & { lamp: number };

export interface PairMap extends momentum.FlightLeg {
  id: string;
  version: number;
  arrival: ArrivalDisc;
  system: { system: bodies.BodySystem; at: momentum.FlightPickup; firstRock: number };
  giants: Giant[];
  par: number;
  guide: momentum.FlightPickup[];
}

const unit = ([x, y, z]: Vec): Vec => {
  const long = Math.sqrt(x * x + y * y + z * z);
  return [x / long, y / long, z / long];
};
const place = ([x, y, z]: Vec): momentum.FlightPickup => ({
  x: x - TUNING.start[0],
  y: y - TUNING.start[1],
  z: z - TUNING.start[2],
});

/** The points of a road, and one half way between each two. */
const roadOf = (points: momentum.FlightPickup[]): momentum.FlightPickup[] =>
  points.flatMap((p, i) => {
    const next = points[i + 1];
    if (!next) return [{ ...p }];
    return [{ ...p }, { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2, z: (p.z + next.z) / 2 }];
  });

export function makePair(): PairMap {
  const { start, aim, river, bridge, whirl, gate, harbour, net, room } = TUNING;
  const at = place([0, 0, 0]);
  const plain = bodies.whiteDwarfPair();
  // Version 1 of the two: a drawn-out star is hit as one ball. The road and the ghosts were laid out for that, and the tip
  // of the drop reaches into them.
  const system: bodies.BodySystem = { ...plain, version: 1, charge: TUNING.charge };
  const seconds = bodies.layOut(system).couples[0]!.seconds;
  if ('pair' in system.bodies)
    system.bodies = { ...system.bodies, start: 1 - TUNING.level / seconds };
  const { rocks, pulls, lamps } = bodies.effectsOf(system, { at, hasDrops: false });
  const shapes = TUNING.giants.map(({ kind, at: where, radius, along }): Giant => {
    const balls = giantRocks(kind, place(where), radius, unit(along));
    const first = rocks.length;
    rocks.push(...balls);
    return { kind, rocks: balls.map((_, i) => first + i) };
  });
  const orbit = rocks.slice(0, 2).map((r) => r.orbits![0]!.long);
  const middles = [-1, 1].map((side, i) => {
    const [x, y, z] = orbit[i]!;
    return place([side * Math.sqrt(x * x + y * y + z * z), 0, 0]);
  });
  const end = place(gate.at);
  const normal = unit(gate.along);
  const beyond = (by: number) => ({
    x: end.x + normal[0] * by,
    y: end.y + normal[1] * by,
    z: end.z + normal[2] * by,
  });
  const span = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = [place(start), ...middles, end].map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const tube = (t: typeof river | typeof bridge, more: momentum.FlightPickup[] = []) => ({
    ...t.gas,
    tube: { line: [...t.line.map(place), ...more], radius: t.radius },
    flow: [...t.flow, ...more.map(() => 130)],
  });
  const middle = place([aim[0], aim[1], 0]);
  return {
    id: 'pair',
    version: 3,
    seed: 0,
    length: at.z,
    par: TUNING.par,
    isSafe: true,
    bounds: { x: span('x'), y: span('y'), z: span('z') },
    arrival: {
      middle: [middle.x, middle.y, middle.z],
      before: -start[2],
      least: TUNING.arrival,
      sides: [[...TUNING.sides]],
      radius: TUNING.arrival,
      course: [0, 0, 1],
      up: [0, 1, 0],
      own: {
        right: (start[0] - aim[0]) / TUNING.arrival,
        up: (start[1] - aim[1]) / TUNING.arrival,
      },
    },
    gates: [
      {
        ...middles[0]!,
        radius: rocks[0]!.radius,
        light: { ...lamps[0]!.light },
        lamp: 0,
      } as MovingStar,
    ],
    destination: { ...end, radius: gate.radius, normal, name: 'The Pair', isShut: true },
    rocks,
    giants: shapes,
    system: { system, at, firstRock: 0 },
    wisps: [],
    orbs: [],
    pulls,
    lamps,
    guide: roadOf([...river.line.map(place), end]),
    mist: [
      tube(river, [beyond(TUNING.past - river.radius)]),
      {
        ...whirl.gas,
        disc: {
          ...middles[0]!,
          normal: [0, 1, 0],
          ...{ inner: whirl.inner, outer: whirl.outer, half: whirl.half },
          rounds: whirl.rounds.map((r) => ({ ...r })),
        },
      },
      tube(bridge),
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
  } as PairMap;
}

/** What `momentum.linePilot` flies for each of the four ghosts, from the slowest to the quickest. */
export function pairLines(): Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line> {
  const { guide, destination: gate } = makePair();
  const line = (who: 'pilot' | 'ace' | 'legend'): momentum.Line => {
    const { by, out, delay } = TUNING.lines[who];
    const { x, y, z } = gate;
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
