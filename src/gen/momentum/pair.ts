import { cos, PI, sin } from '@/core/dmath';
import { bodies, type momentum } from '@/sim';
import { type Giant, type GiantKind, giantRocks } from './giants';
import type { ArrivalDisc } from './lighthouse';

type Vec = [x: number, y: number, z: number];

/**
 * Seen from the point that both stars go round: +z is the way the ship comes in, +x the pilot's right. The large star
 * stands on the right of the way in and the small one behind it, also a little to the right. The ship comes in so high that
 * its way straight on leads over both, and the gate stands at that height to the right of the small one, entered on the way
 * back. So whoever flies straight on turns over the small star on the sling. And whoever leans to the large star on the
 * way has more light and the shorter way, since the gate is on that side. 1 cu is 25 km.
 */
const TUNING = {
  /** How much light counts for. The stars' own numbers say how it is shared between them. */
  charge: 0.8,
  /** Both stars pull truly wherever it is more than this, cu/s², a thousandth of the ship's own thrust. */
  faintest: 0.1,
  /** So many seconds into the flight the small star stands so many degrees to the left of straight on, seen from the large one. */
  level: 5,
  turn: 9,
  /** Where the ship arrives when the pilot leaves it to the computer. The course is moved so that this is its origin. */
  start: [-506, 730, -3343] as Vec,
  /** The pilot chooses the side of the large star on which to arrive, and always as far from the line through its middle, cu. */
  aim: [344, 0] as [x: number, y: number],
  arrival: 1120,
  sides: [115, 165] as [from: number, to: number],
  /**
   * The safe road: straight in past the large star, and up to where it passes high over the small one. It carries a ship
   * that drifts, and is too thin to hold one that burns.
   */
  river: {
    line: [
      [-506, 730, -2993],
      [-493, 761, -1943],
      [-482, 863, -1092],
      [-437, 993, -6],
    ] as Vec[],
    flow: 185,
    radius: 194,
    gas: { drag: 0.5, pull: 38, fuel: 2, edge: 60 },
  },
  /** A thin stream that leads whoever drifts in below the road up onto it, before the small star is in the way. */
  feeder: {
    line: [
      [-806, 80, -3118],
      [-486, 770, -1600],
    ] as Vec[],
    flow: 185,
    radius: 251,
    gas: { drag: 0.5, pull: 20, fuel: 2, edge: 60 },
  },
  /** Its second part turns down to the gate, and holds everybody. It lies over the race line, which it would bend. */
  loop: {
    line: [
      [-437, 993, -6],
      [-506, 1070, 427],
      [-533, 1020, 784],
      [-222, 1085, 921],
      [35, 836, 817],
    ] as Vec[],
    flow: 180,
    radius: 200,
    gas: { drag: 2.7, pull: 211, fuel: 2, edge: 60 },
  },
  /**
   * The buoys, from the river to the gate. They keep to the gas but not to its middle: who follows them at a steady 200 cu/s
   * brakes for less than a tenth of the way, most of it in the mouth, which is faster than that.
   */
  guide: [
    [-506, 730, -2993],
    [-511, 757, -1929],
    [-483, 893, -1130],
    [-482, 1013, -30],
    [-494, 1051, 398],
    [-438, 1043, 696],
    [-192, 1014, 847],
    [105, 807, 717],
  ] as Vec[],
  /** What the large star loses falls on the small one, and bends aside on its way because the two go round. As `turn` 90. */
  bridge: {
    line: [
      [930, 0, 0],
      [400, 0, -20],
      [-200, 0, -110],
      [-620, 0, -330],
    ] as Vec[],
    flow: [120, 220, 330, 420],
    /**
     * As fast as gas truly falls there: from rest between the two, to 150 at the face of the small star, 20 of it the
     * star's own motion. The last place lies inside the star. Only the test pages have it as yet.
     */
    trueFlow: [0, 60, 100, 155],
    radius: 150,
    gas: { drag: 0.3, pull: 220, fuel: 2, edge: 60 },
  },
  gate: { at: [630, 837, 342] as Vec, along: [0.266, 0, -0.964] as Vec, radius: 190 },
  /**
   * Three streams run together before the gate, as a funnel. Where they overlap the gas moves straight on, and toward the
   * edge it moves inward. So it gathers whoever comes out of the swing a little off, and brings the ship in.
   */
  mouth: {
    long: 560,
    wide: 344,
    // It ends before the gate: where it met the gas from behind, a slow ship came to rest between the two.
    near: 246,
    radius: 266,
    flow: 368,
    gas: { drag: 2.4, pull: 419, fuel: 2, edge: 80 },
  },
  /** Whoever misses the gate is caught here, and led back: past the gate, beside the large star, and far behind the small one. */
  nets: [
    {
      at: [758, 837, -121],
      normal: [0.266, 0, -0.964],
      outer: 1000,
      ways: [
        [816, 837, -333],
        [696, 837, 101],
      ],
    },
    // On the gate's side of the large star, for whoever burns on past the gate the wrong way.
    {
      at: [994, 930, -2243],
      normal: [0, 0, 1],
      outer: 1000,
      ways: [
        [994, 930, -2393],
        [994, 930, -1543],
        [824, 837, -393],
      ],
    },
    {
      at: [-504, 730, 1960],
      normal: [0, 0, 1],
      outer: 2600,
      ways: [
        [-427, 827, 2042],
        [-354, 730, 1610],
        [-4, 720, 1227],
        [566, 837, 573],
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
    { kind: 'rubble', at: [-2904, -520, 1027], radius: 230, along: [1, 0, 0] },
    { kind: 'split', at: [1296, 980, 1227], radius: 260, along: [0.7, 0.5, -0.5] },
    { kind: 'long', at: [2196, -320, -373], radius: 300, along: [0.3, 0.9, 0.3] },
    { kind: 'long', at: [-1908, 830, -2473], radius: 210, along: [0.8, 0.2, 0.55] },
  ] as { kind: GiantKind; at: Vec; radius: number; along: Vec }[],
  /**
   * How the game's own four fly it, by the ship's clock over the system and the crossing after it. They differ by how close
   * to the small star they dare to turn. The Legend and the Ace do it on the sling, the Pilot on the engine alone, and the
   * Cadet flies from buoy to buoy.
   */
  lines: {
    // Each is a line of keys that a hand can press, and that arrives with any one of them a little off (`pair.flight.test.ts`).
    legend: {
      by: [
        { to: [-462, 670, -1569] as Vec, speed: 744, sling: false },
        { to: [-375, 465, 141] as Vec, speed: 671, sling: false },
        { to: [-88, 401, 875] as Vec, speed: 312, sling: true },
      ],
      out: 494,
      delay: 0,
    },
    ace: {
      by: [
        { to: [-467, 669, -1305] as Vec, speed: 628, sling: false },
        { to: [-366, 595, 189] as Vec, speed: 813, sling: false },
        { to: [-170, 749, 907] as Vec, speed: 493, sling: true },
      ],
      out: 476,
      delay: 0.1,
    },
    pilot: {
      by: [
        { to: [-170, 763, -159] as Vec, speed: 695, sling: true },
        { to: [900, 678, -188] as Vec, speed: 609, sling: false },
      ],
      out: 381,
      delay: 0.2,
    },
    cadet: { speed: 240, delay: 0.25, room: 150 },
  },
  /** Quicker than the gas alone brings a ship in, so that it has to be flown. */
  par: 25,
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

export interface PairOptions {
  /** The gas that falls from the large star to the small one is as fast as it truly would be, and not three times that. */
  hasTrueBridge?: boolean;
}

export function makePair({ hasTrueBridge = false }: PairOptions = {}): PairMap {
  const { start, aim, river, feeder, loop, bridge, gate, mouth, harbour, nets, net, room } = TUNING;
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
  // The round end of the gas reaches just up to the gate.
  const before = gate.at.map((v, i) => v - unit(gate.along)[i]! * loop.radius) as Vec;
  const last = [...loop.line, before];
  const ahead = (far: number) => gate.at.map((v, i) => v - unit(gate.along)[i]! * far) as Vec;
  return {
    id: 'pair',
    version: 8,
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
    guide: roadOf([...TUNING.guide, gate.at].map(place)),
    mist: [
      tube(
        river.line,
        river.radius,
        river.line.map(() => river.flow),
        river.gas,
      ),
      tube(
        feeder.line,
        feeder.radius,
        feeder.line.map(() => feeder.flow),
        feeder.gas,
      ),
      tube(
        last,
        loop.radius,
        last.map(() => loop.flow),
        loop.gas,
      ),
      ...[90, 210, 330].map((degrees) => {
        const [x, y, z] = ahead(mouth.long);
        const [ux, , uz] = unit(gate.along);
        // Round the way in, which lies flat.
        const aside = mouth.wide * cos((degrees * PI) / 180);
        const up = mouth.wide * sin((degrees * PI) / 180);
        return tube(
          [[x + uz * aside, y + up, z - ux * aside], ahead(mouth.near)],
          mouth.radius,
          [mouth.flow, mouth.flow],
          mouth.gas,
        );
      }),
      tube(
        bridge.line.map(turned),
        bridge.radius,
        hasTrueBridge ? bridge.trueFlow : bridge.flow,
        bridge.gas,
      ),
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

/** The one line of each of the game's own four, on a page of its own and in a race alike. */
export function pairLines(): Lines {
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
