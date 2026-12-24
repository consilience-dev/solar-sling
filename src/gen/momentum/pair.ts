import { cos, PI, sin } from '@/core/dmath';
import { bodies, type momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';
import type { ArrivalDisc } from './lighthouse';

type Vec = [x: number, y: number, z: number];

/**
 * Seen from the point that both stars go round: +z is the way the ship comes in, +x the pilot's right. The large star
 * stands on the right of the way in and the small one behind it on the left, and the gate is back on the near side of the
 * small one. So whoever flies round both, and comes back, has the shortest way that gathers light enough. 1 cu is 25 km.
 */
const TUNING = {
  /** How much light counts for. The stars' own numbers say how it is shared between them. */
  charge: 0.7,
  /** Both stars pull truly wherever it is more than this, cu/s², a thousandth of the ship's own thrust. */
  faintest: 0.1,
  /** So many seconds into the flight the small star stands so many degrees to the left of straight on, seen from the large one. */
  level: 5,
  turn: 28,
  /** Where the ship arrives when the pilot leaves it to the computer. The course is moved so that this is its origin. */
  start: [-328, -60, -3470] as Vec,
  /** The pilot chooses the side of the large star on which to arrive, and always as far from the line through its middle, cu. */
  aim: [720, 0] as [x: number, y: number],
  arrival: 1050,
  sides: [90, 270] as [from: number, to: number],
  /**
   * The safe road: wide of the large star, over the bridge of gas, round behind the small one and back to the gate. It
   * carries a ship that drifts, and is too thin to hold one that burns.
   */
  river: {
    line: [
      [-328, -60, -3120],
      [-370, -40, -2750],
      [-460, 60, -2150],
      [-440, 200, -1500],
      [-330, 330, -800],
      [-210, 480, -100],
    ] as Vec[],
    flow: 185,
    radius: 140,
    gas: { drag: 0.5, pull: 160, fuel: 2, edge: 60 },
  },
  /** Two thin streams that lead whoever drifts in above or below the road onto it, before the small star is in the way. */
  feeders: {
    lines: [
      [
        [-285, 340, -3350],
        [-440, 100, -1900],
      ],
      [
        [-285, -420, -3350],
        [-440, 100, -1900],
      ],
    ] as Vec[][],
    flow: 185,
    radius: 340,
    gas: { drag: 0.5, pull: 30, fuel: 2, edge: 60 },
  },
  /** Its second part, over the small star and round behind it, turns too hard to drift along, and holds everybody. */
  loop: {
    line: [
      [-210, 480, -100],
      [-130, 520, 450],
      [-140, 480, 1020],
      [-390, 370, 1400],
      [-740, 290, 1290],
      [-960, 220, 900],
      [-960, 150, 380],
    ] as Vec[],
    flow: 180,
    radius: 200,
    gas: { drag: 2.5, pull: 180, fuel: 2, edge: 60 },
  },
  /** What the large star loses falls on the small one, and bends aside on its way because the two go round. As `turn` 90. */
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
  gate: { at: [-923, 80, -206] as Vec, along: [-0.469, 0, -0.883] as Vec, radius: 190 },
  /** Whoever misses the gate is caught here, and led back: past the gate, and far behind the small star. */
  nets: [
    {
      at: [-1357, 80, -383],
      normal: [-0.469, 0, -0.883],
      outer: 1000,
      ways: [
        [-1560, 80, -466],
        [-1163, 80, -304],
      ],
    },
    {
      at: [-300, 200, 2250],
      normal: [0, 0, 1],
      outer: 2600,
      ways: [
        [-300, 200, 2450],
        [-420, 230, 1950],
        [-760, 270, 1500],
        [-960, 220, 900],
      ],
    },
  ] as { at: Vec; normal: Vec; outer: number; ways: Vec[] }[],
  net: {
    half: 330,
    inward: [
      [0, 0],
      [200, 120],
      [500, 260],
      [2500, 330],
    ] as [at: number, inward: number][],
    gas: { drag: 1.2, pull: 260, fuel: 2, edge: 80 },
  },
  harbour: { flow: 160, radius: 260, gas: { drag: 1.2, pull: 260, fuel: 2, edge: 120 } },
  /** The big rocks to find the way by. Like the gate they stand still, while the stars go round. */
  giants: [
    { kind: 'rubble', at: [2300, -650, 900], radius: 230, along: [1, 0, 0] },
    { kind: 'split', at: [-1900, 850, 1100], radius: 260, along: [0.7, 0.5, -0.5] },
    { kind: 'long', at: [-2800, -450, -500], radius: 300, along: [0.3, 0.9, 0.3] },
    { kind: 'long', at: [-1500, 700, -2600], radius: 210, along: [0.8, 0.2, 0.55] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /**
   * How the game's own four fly it: two turn on the sling, the third on the engine alone, and the first flies from buoy
   * to buoy. These are their quickest ways to the gate.
   */
  lines: {
    legend: {
      by: [
        { to: [-228, -51, -508] as Vec, speed: 616, sling: false },
        { to: [-289, 10, -46] as Vec, speed: 437, sling: true },
      ],
      out: 465,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-337, 3, -1057] as Vec, speed: 450, sling: false },
        { to: [-458, -16, 131] as Vec, speed: 350, sling: true },
      ],
      out: 450,
      delay: 0.05,
    },
    pilot: {
      by: [
        { to: [-181, -43, -1088] as Vec, speed: 380, sling: false },
        { to: [-716, 74, -97] as Vec, speed: 243, sling: false },
      ],
      out: 329,
      delay: 0.1,
    },
    cadet: { speed: 240, delay: 0.25, room: 150 },
  },
  /** And in a race of systems, where more light makes the next crossing shorter: closer to the small star, and for longer. */
  raceLines: {
    legend: {
      by: [{ to: [-202, 17, 297] as Vec, speed: 608, sling: true }],
      out: 642,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-338, 37, -799] as Vec, speed: 450, sling: false },
        { to: [-240, -15, 299] as Vec, speed: 450, sling: true },
      ],
      out: 436,
      delay: 0.05,
    },
    pilot: {
      by: [
        { to: [-291, -47, -1073] as Vec, speed: 380, sling: false },
        { to: [-48, 44, -364] as Vec, speed: 380, sling: false },
      ],
      out: 376,
      delay: 0.1,
    },
  },
  par: 55,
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

/** A place of the bridge, which is drawn with the small star on the left, turned to where the two stand. */
const turned = ([x, y, z]: Vec): Vec => {
  const angle = (TUNING.turn * PI) / 180;
  const [aside, on] = [sin(angle), cos(angle)];
  return [x * aside + z * on, y, z * aside - x * on];
};

export function makePair(): PairMap {
  const { start, aim, river, feeders, loop, bridge, whirl, gate, harbour, nets, net, room } =
    TUNING;
  const at = place([0, 0, 0]);
  const plain = bodies.whiteDwarfPair();
  const system: bodies.BodySystem = { ...plain, charge: TUNING.charge };
  const seconds = bodies.layOut(system).couples[0]!.seconds;
  if ('pair' in system.bodies)
    system.bodies = {
      ...system.bodies,
      start: 1 - TUNING.level / seconds + (90 - TUNING.turn) / 360 - 1,
    };
  const layout = bodies.layOut(system);
  const { rocks, pulls, lamps } = bodies.effectsOf(system, { at, faintest: TUNING.faintest });
  const shapes = TUNING.giants.map(({ kind, at: where, radius, along }): Giant => {
    const balls = giantRocks(kind, place(where), radius, unit(along));
    const first = rocks.length;
    rocks.push(...balls);
    return { kind, rocks: balls.map((_, i) => first + i) };
  });
  const middles = layout.bodies.map((body) => place(bodies.whereAt(body, TUNING.level)));
  const end = place(gate.at);
  const span = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = [place(start), ...middles, end].map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  const tube = (
    line: Vec[],
    radius: number,
    flow: number[],
    gas: Omit<momentum.FlightMist, 'tube'>,
  ) => ({
    ...gas,
    tube: { line: line.map(place), radius },
    flow: [...flow],
  });
  const middle = place([aim[0], aim[1], 0]);
  const road = [...river.line, ...loop.line.slice(1), gate.at];
  // The round end of the gas reaches just up to the gate.
  const before = gate.at.map((v, i) => v - unit(gate.along)[i]! * loop.radius) as Vec;
  const last = [...loop.line, before];
  return {
    id: 'pair',
    version: 4,
    seed: 0,
    length: at.z,
    par: TUNING.par,
    isSafe: true,
    bounds: { x: span('x'), y: span('y'), z: [span('z')[0], place(nets.at(-1)!.at).z + net.half] },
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
    destination: {
      ...end,
      radius: gate.radius,
      normal: unit(gate.along),
      name: 'The Pair',
      isShut: true,
    },
    rocks,
    giants: shapes,
    system: { system, at, firstRock: 0 },
    wisps: [],
    orbs: [],
    pulls,
    lamps,
    guide: roadOf(road.map(place)),
    mist: [
      tube(
        river.line,
        river.radius,
        river.line.map(() => river.flow),
        river.gas,
      ),
      ...feeders.lines.map((line) =>
        tube(
          line,
          feeders.radius,
          line.map(() => feeders.flow),
          feeders.gas,
        ),
      ),
      tube(
        last,
        loop.radius,
        last.map(() => loop.flow),
        loop.gas,
      ),
      {
        ...whirl.gas,
        disc: {
          ...middles[0]!,
          normal: [0, 1, 0],
          ...{ inner: whirl.inner, outer: whirl.outer, half: whirl.half },
          rounds: whirl.rounds.map((r) => ({ ...r })),
        },
      },
      tube(bridge.line.map(turned), bridge.radius, bridge.flow, bridge.gas),
      ...nets.flatMap(({ at: where, normal, outer, ways }) => [
        tube(
          ways,
          harbour.radius,
          ways.map(() => harbour.flow),
          harbour.gas,
        ),
        {
          ...net.gas,
          disc: {
            ...place(where),
            normal: unit(normal),
            ...{ inner: 0, outer, half: net.half },
            rounds: net.inward.map(([from, inward]) => ({ at: from, round: 0, inward })),
          },
        },
      ]),
    ],
  } as PairMap;
}

type Lines = Record<'cadet' | 'pilot' | 'ace' | 'legend', momentum.Line>;

function linesOf(all: typeof TUNING.lines | typeof TUNING.raceLines): Lines {
  const { guide, destination: gate } = makePair();
  const line = (who: 'pilot' | 'ace' | 'legend'): momentum.Line => {
    const { by, out, delay } = all[who];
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

/** The quickest ways to the gate of the game's own four, each as well as it flies. */
export const pairLines = (): Lines => linesOf(TUNING.lines);

/** Their best ways in a race of systems, by the ship's clock over the system and the crossing after it. */
export const pairRaceLines = (): Lines => linesOf(TUNING.raceLines);
