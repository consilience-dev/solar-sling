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
  turn: 32.7,
  /** Where the ship arrives when the pilot leaves it to the computer. The course is moved so that this is its origin. */
  start: [-98, 600, -3470] as Vec,
  /** The pilot chooses the side of the large star on which to arrive, and always as far from the line through its middle, cu. */
  aim: [720, 0] as [x: number, y: number],
  arrival: 1050,
  sides: [120, 180] as [from: number, to: number],
  /**
   * The safe road: wide of the large star, over the bridge of gas, round behind the small one and back to the gate. It
   * carries a ship that drifts, and is too thin to hold one that burns.
   */
  river: {
    line: [
      [-98, 600, -3120],
      [-111, 631, -2070],
      [-122, 733, -1219],
      [-167, 863, -133],
    ] as Vec[],
    flow: 185,
    radius: 120,
    gas: { drag: 0.5, pull: 53, fuel: 2, edge: 60 },
  },
  /** Two thin streams that lead whoever drifts in above or below the road onto it, before the small star is in the way. */
  feeders: {
    lines: [
      [
        [-496, 8, -3299],
        [-173, 595, -1669],
      ],
      [
        [228, 683, -3569],
        [-151, 683, -1721],
      ],
    ] as Vec[][],
    flow: 185,
    radius: 297,
    gas: { drag: 0.5, pull: 35, fuel: 2, edge: 60 },
  },
  /** Its second part, over the small star and round behind it, turns too hard to drift along, and holds everybody. */
  loop: {
    line: [
      [-167, 863, -133],
      [-98, 940, 300],
      [-71, 890, 657],
      [-382, 955, 794],
      [-639, 706, 690],
    ] as Vec[],
    flow: 180,
    radius: 200,
    gas: { drag: 2.7, pull: 211, fuel: 2, edge: 60 },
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
  gate: { at: [-1234, 707, 215] as Vec, along: [-0.266, 0, -0.964] as Vec, radius: 190 },
  /**
   * Four streams run together before the gate, as a funnel. Where they overlap the gas moves straight on, and toward the
   * edge it moves inward. So it gathers whoever comes out of the swing a little off, and brings the ship in.
   */
  mouth: {
    long: 620,
    wide: 405,
    // It ends before the gate: where it met the gas from behind, a slow ship came to rest between the two.
    near: 252,
    radius: 250,
    flow: 350,
    gas: { drag: 3, pull: 316, fuel: 2, edge: 80 },
  },
  /** Whoever misses the gate is caught here, and led back: past the gate, and far behind the small star. */
  nets: [
    {
      at: [-1362, 707, -248],
      normal: [-0.266, 0, -0.964],
      outer: 1000,
      ways: [
        [-1420, 707, -460],
        [-1300, 707, -26],
      ],
    },
    {
      at: [-100, 600, 1833],
      normal: [0, 0, 1],
      outer: 2600,
      ways: [
        [-177, 697, 1915],
        [-250, 600, 1483],
        [-600, 590, 1100],
        [-1170, 707, 446],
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
    gas: { drag: 1.2, pull: 231, fuel: 2, edge: 80 },
  },
  harbour: { flow: 360, radius: 338, gas: { drag: 3, pull: 400, fuel: 2, edge: 120 } },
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
        { to: [-68, 548, -1564] as Vec, speed: 635, sling: false },
        { to: [-478, 453, 423] as Vec, speed: 553, sling: true },
      ],
      out: 508,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-253, 612, -209] as Vec, speed: 469, sling: false },
        { to: [-376, 611, 356] as Vec, speed: 284, sling: true },
      ],
      out: 429,
      delay: 0.05,
    },
    pilot: {
      by: [
        { to: [-66, 495, -956] as Vec, speed: 380, sling: false },
        { to: [-673, 599, 267] as Vec, speed: 365, sling: false },
      ],
      out: 352,
      delay: 0.1,
    },
    cadet: { speed: 240, delay: 0.25, room: 150 },
  },
  /** And in a race of systems, where more light makes the next crossing shorter: closer to the small star, and for longer. */
  raceLines: {
    legend: {
      by: [
        { to: [-55, 552, -944] as Vec, speed: 625, sling: false },
        { to: [-477, 427, 468] as Vec, speed: 640, sling: true },
      ],
      out: 635,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-181, 442, -1384] as Vec, speed: 470, sling: false },
        { to: [-485, 438, 944] as Vec, speed: 470, sling: true },
      ],
      out: 436,
      delay: 0.05,
    },
    pilot: {
      by: [{ to: [-362, 438, 199] as Vec, speed: 380, sling: false }],
      out: 380,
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
  const { start, aim, river, feeders, loop, bridge, whirl, gate, mouth, harbour, nets, net, room } =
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
  const ahead = (far: number) => gate.at.map((v, i) => v - unit(gate.along)[i]! * far) as Vec;
  return {
    id: 'pair',
    version: 5,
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
      ...[0, 1, 2, 3].map((quarter) => {
        const [x, y, z] = ahead(mouth.long);
        const [ux, , uz] = unit(gate.along);
        // To the four sides of the way in, which lies flat.
        const [aside, up] = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][quarter]!;
        const far: Vec = [
          x - uz * aside! * mouth.wide,
          y + up! * mouth.wide,
          z + ux * aside! * mouth.wide,
        ];
        return tube([far, ahead(mouth.near)], mouth.radius, [mouth.flow, mouth.flow], mouth.gas);
      }),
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
