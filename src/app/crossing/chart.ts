import { crossing, map, type momentum } from '@/sim';
import type { SystemChart } from '@/ui/race/approach';

type Point = Readonly<{ x: number; y: number; z: number }>;
type Place = readonly [x: number, y: number, z: number];
type Mist = NonNullable<momentum.FlightLeg['mist']>[number];
type Disc = NonNullable<Mist['disc']>;

const DEGREES = 180 / Math.PI;
const TUNING = {
  /** Arrows round a disc of gas, and how far out they are, shell radii. */
  round: 10,
  out: 0.72,
  /**
   * A disc seen from its edge would be a line, and nobody could tell which way it turns. The chart tips it open, so that
   * it is at least so high for its width, with the near side low.
   */
  open: 0.36,
  /** Arrows along a road of gas are so far apart, shell radii. Gas that goes mostly toward the pilot gets none. */
  apart: 0.4,
  across: 0.45,
  /** A disc lies across the way to the star, with clear space over and under it, if it is seen no more open than this. */
  edgeOn: 0.4,
  /** A road is met on the ring if it begins so near to it, shell radii. */
  onRing: 0.15,
  words: { along: 'with the gas', against: 'against the gas', clear: 'clear space' },
};

const dot = (a: Place, b: Place) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Place, b: Place): Place => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Places all round a disc of gas, from its middle. */
function placesRound({ normal, inner, outer }: Disc, wanted: number): Place[] {
  const radius = Math.min(outer, Math.max(inner, wanted));
  const least = Math.abs(normal[1]) < 0.9 ? 1 : 0;
  const aside = cross(normal, least ? [0, 1, 0] : [1, 0, 0]);
  const long = Math.sqrt(dot(aside, aside));
  const side: Place = [aside[0] / long, aside[1] / long, aside[2] / long];
  const deep = cross(normal, side);
  return Array.from({ length: TUNING.round }, (_, i) => {
    const angle = (2 * Math.PI * i) / TUNING.round;
    const [a, b] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    return [a * side[0] + b * deep[0], a * side[1] + b * deep[1], a * side[2] + b * deep[2]];
  });
}

/** A system as the ship's computer draws it for a pilot who comes in: flat, plain, and with what matters for the way. */
export function chartOf(
  name: string,
  { gates, destination, rocks, lamps = [], mist = [] }: momentum.FlightLeg,
  shell: crossing.ArrivalShell,
): SystemChart {
  const { middle, radius, course, up } = shell;
  const right = crossing.rightOf(shell);
  const { round: _, out, open, apart, across } = TUNING;
  const spot = ({ x, y, z }: { x: number; y: number; z: number }) => {
    const from: Place = [x - middle[0], y - middle[1], z - middle[2]];
    return { x: dot(from, right) / radius, y: dot(from, up) / radius };
  };
  const round = (body: { x: number; y: number; z: number; radius: number }) => ({
    ...spot(body),
    radius: body.radius / radius,
  });

  const roadFlows = (gas: Mist, line: readonly { x: number; y: number; z: number }[]) =>
    line.slice(1).flatMap((b, i) => {
      const a = line[i]!;
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (apart * radius));
      return Array.from({ length: steps }, (_, j) => (j + 0.5) / steps).flatMap((t) => {
        const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const flow = map.flowAt(gas, at, [0, 0, 0]);
        const [over, rise] = [dot(flow, right), dot(flow, up)];
        const seen = Math.hypot(over, rise);
        if (seen === 0 || seen < across * Math.sqrt(dot(flow, flow))) return [];
        return [{ ...spot(at), turn: Math.atan2(rise, over) * DEGREES, isFar: false }];
      });
    });

  /** How a disc lies in the view, and how much the chart tips it open. */
  const tipOf = ({ normal }: Disc) => {
    const [x, y] = [dot(normal, right), dot(normal, up)];
    const long = Math.hypot(x, y);
    const high = Math.abs(dot(normal, course));
    if (long < 1e-6) return { away: [0, 1] as const, more: 0, high, turned: 0 };
    const sign = y < 0 ? -1 : 1;
    const away = [(sign * x) / long, (sign * y) / long] as const;
    const turned = Math.atan2(-away[0], away[1]) * DEGREES;
    return { away, more: Math.max(0, open - high), high: Math.max(high, open), turned };
  };
  const discFlows = (gas: Mist, disc: Disc) => {
    const { away, more } = tipOf(disc);
    const seen = (v: Place) => {
      const deep = dot(v, course) * more;
      return [dot(v, right) + away[0] * deep, dot(v, up) + away[1] * deep] as const;
    };
    const { x, y } = spot(disc);
    return placesRound(disc, out * radius).map((from) => {
      const at = { x: disc.x + from[0], y: disc.y + from[1], z: disc.z + from[2] };
      const [over, rise] = seen(map.flowAt(gas, at, [0, 0, 0]));
      const [dx, dy] = seen(from);
      const turn = Math.atan2(rise, over) * DEGREES;
      return { x: x + dx / radius, y: y + dy / radius, turn, isFar: dot(from, course) > 0 };
    });
  };

  /** In a disc the ship flies with the gas or against it. Which one goes by the limb where it passes the star. */
  const sidesOf = (gas: Mist, disc: Disc) => {
    const { edgeOn, words } = TUNING;
    // Gas round another star is not beside this one.
    const { x: over, y: rise } = spot(disc);
    if (Math.hypot(over, rise) * radius > disc.inner) return [];
    if (Math.abs(dot(disc.normal, course)) > edgeOn) return [];
    const { away } = tipOf(disc);
    const limb: Place = cross(disc.normal, course);
    const long = Math.sqrt(dot(limb, limb));
    const sides = [1, -1].map((sign) => {
      const far = (sign * (disc.inner + disc.outer)) / 2 / long;
      const at = {
        x: disc.x + limb[0] * far,
        y: disc.y + limb[1] * far,
        z: disc.z + limb[2] * far,
      };
      const isAlong = dot(map.flowAt(gas, at, [0, 0, 0]), course) > 0;
      const [x, y] = [(sign * dot(limb, right)) / long, (sign * dot(limb, up)) / long];
      return { x, y, text: isAlong ? words.along : words.against };
    });
    const [x, y] = away;
    return [...sides, { x, y, text: words.clear }, { x: -x, y: -y, text: words.clear }];
  };

  /** Without turning gas: the side where a road of gas takes the ship along, and the clear ones. */
  const roadSides = () => {
    const { words, onRing } = TUNING;
    const roads = mist.flatMap(({ tube }) => {
      const first = tube && spot(tube.line[0]!);
      if (!first) return [];
      const far = Math.hypot(first.x, first.y);
      const isMet = Math.abs(far - 1) < onRing + tube.radius / radius;
      const [a, b] = tube.line as [Point, Point];
      const way: Place = [b.x - a.x, b.y - a.y, b.z - a.z];
      const isAlong = dot(way, course) > 0.5 * Math.sqrt(dot(way, way));
      return isMet && isAlong ? [{ x: first.x / far, y: first.y / far }] : [];
    });
    const [road] = roads;
    if (!road) return [];
    const { x, y } = road;
    const clear = [
      { x: -x, y: -y },
      { x: -y, y: x },
      { x: y, y: -x },
    ];
    return [{ ...road, text: words.along }, ...clear.map((at) => ({ ...at, text: words.clear }))];
  };

  // The stars are rocks too. They are drawn where they are as the ship arrives.
  const still = rocks.map((rock) => {
    const [x, y, z] = map.rockAt(rock, 0, [0, 0, 0]);
    return { x, y, z, radius: rock.radius };
  });
  const lights = new Map<number, number>();
  for (const { rock, light } of lamps) if (rock !== undefined) lights.set(rock, light.at);
  const isAt = (a: Point, b: Point) => a.x === b.x && a.y === b.y && a.z === b.z;
  for (const gate of gates) {
    const i = still.findIndex((rock) => isAt(rock, gate));
    if (gate.light && i >= 0 && !lights.has(i)) lights.set(i, gate.light.at);
  }
  // A disc without a hole is a net behind the gate for whoever misses it, and nothing to choose a side by.
  const turning = mist.filter(({ disc }) => disc && disc.inner > 0);
  const named = turning.flatMap((gas) => sidesOf(gas, gas.disc!));
  return {
    name,
    stars: [...lights].map(([i, light]) => ({ ...round(still[i]!), light: light / radius })),
    gate: round(destination),
    rocks: still.filter((_, i) => !lights.has(i)).map(round),
    roads: mist.flatMap(({ tube }) =>
      tube ? [{ line: tube.line.map(spot), radius: tube.radius / radius }] : [],
    ),
    discs: turning.map(({ disc }) => {
      const { high, turned } = tipOf(disc!);
      const long = disc!.outer / radius;
      return { ...spot(disc!), long, short: long * high, turned };
    }),
    flows: [
      ...mist.flatMap((gas) => (gas.tube ? roadFlows(gas, gas.tube.line) : [])),
      ...turning.flatMap((gas) => discFlows(gas, gas.disc!)),
    ],
    sides: named.length > 0 ? named : roadSides(),
  };
}
