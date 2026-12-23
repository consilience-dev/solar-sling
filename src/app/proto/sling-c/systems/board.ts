/**
 * One board of a dangerous system: where the gate is, how many worlds each way round it has, where the star stands
 * and where the rocks are. In the plan the safe way always runs up the right and the fast one up the left.
 */
import type { Rng } from '@/contracts';
import { asin, atan2, clamp, cos, hypot, PI, sin, wrapPi } from '@/core';
import type { Place, Polar } from './layout';

const DEG = PI / 180;

type Span = readonly [number, number];

const STARS: Record<
  'plain' | 'off' | 'big',
  { radius: Span; heat: Span; off?: { r: Span; aside: number } }
> = {
  plain: { radius: [33, 38], heat: [70, 78] },
  /** Stands toward the fast way, which turns into a squeeze. `aside`: degrees up or down from there. */
  off: { radius: [32, 36], heat: [68, 74], off: { r: [28, 44], aside: 50 } },
  big: { radius: [46, 52], heat: [98, 108] },
};

const TUNING = {
  radius: [386, 394] as const,
  /** How far off straight ahead the gate is, degrees. */
  gate: [22, 68] as const,
  /** Worlds on one side, and in all. */
  side: [2, 4] as const,
  most: 7,
  /**
   * `spare` is the way from the start to the first world and from the last to the gate, beyond that between worlds, in
   * steps. `step` is what a step between two worlds may be, degrees.
   */
  safe: { r: [296, 308] as const, spare: 0.65, step: [40, 63] as const, ring: 48 },
  fast: { r: [182, 194] as const, spare: 0.8, step: [42, 68] as const, ring: 43 },
  /** Each world is moved this far along and across its circle, degrees and su. */
  nudge: { angle: 3, r: 5 },
  start: { angle: -86, fromRim: 90, ring: 48 },
  /** The most a motion can lean off the circle, degrees. */
  lean: 40,
  values: { start: 0.22, safe: [0.2, 0.2, 0.25, 0.25], fast: [0.3, 0.3, 0.35, 0.35] },
  /** Seconds of system time at which a fast ship is at the start, and from world to world. */
  at: { start: 1.5, step: 4 },
  /** Rocks that cross the fast way: how many, how far apart, su, and how fast, su per second. */
  belt: { rocks: 6, step: 24, spread: 3, speed: 7 },
  /** Rocks that hang where the ship leaves a ring: outside it, and beside the good way out, su. */
  clump: { rocks: 3, out: 16, beside: 34, step: 11, uneven: 4 },
};

export type StarTrait = keyof typeof STARS;
export type RockTrait = 'belt' | 'clump';

export interface Board {
  radius: number;
  /** Bearing of the gate, rad. Positive toward the safe side. */
  gate: number;
  star: { radius: number; heat: number; off?: Polar };
  places: Array<Omit<Place, 'look'>>;
  /** Round the star, or round the world with number `about` of `places`, with which they travel. */
  rocks: { about?: number; places: Polar[]; speed: number; turns: 1 | -1 };
}

interface Point {
  x: number;
  y: number;
}

const at = (r: number, angle: number): Point => ({ x: r * cos(angle), y: r * sin(angle) });
const seenFrom = (o: Point, p: Point): Polar => ({
  r: hypot(p.x - o.x, p.y - o.y),
  angle: atan2(p.y - o.y, p.x - o.x),
});

/** The numbers of worlds that fit the two ways round, for a gate `gate` degrees toward the safe side. */
function counts(gate: number): Array<[number, number]> {
  const { side, most, safe, fast } = TUNING;
  const fits = (arc: number, n: number, { spare, step }: typeof safe | typeof fast) => {
    const each = arc / (n + spare);
    return each >= step[0] && each <= step[1];
  };
  const found: Array<[number, number]> = [];
  for (let s = side[0]; s <= side[1]; s++)
    for (let f = side[0]; f <= side[1]; f++)
      if (s + f <= most && fits(180 - gate, s, safe) && fits(180 + gate, f, fast))
        found.push([s, f]);
  return found;
}

const ARCS: Record<'safe' | 'fast', Array<Place['arc']>> = {
  // Some fuel after the first sling, one charge after the second.
  safe: [
    { kind: 'fuel', count: 4 },
    { kind: 'boost', count: 1 },
  ],
  // More of both, right at the shortest line.
  fast: [
    { kind: 'fuel', count: 7, tight: true },
    { kind: 'boost', count: 2, tight: true },
  ],
};

/** `toSafeSide`: the gate is toward the safe way round, which makes that the short one. Null when nothing fits. */
export function makeBoard(
  rng: Rng,
  traits: { star: StarTrait; rocks: RockTrait; toSafeSide: boolean },
): Board | null {
  const t = TUNING;
  const gate = rng.range(...t.gate) * (traits.toSafeSide ? 1 : -1);
  const options = counts(gate);
  if (options.length === 0) return null;
  const [safe, fast] = rng.pick(options);
  const radius = rng.range(...t.radius);
  const kind = STARS[traits.star];
  const off = kind.off && {
    r: rng.range(...kind.off.r),
    angle: PI + rng.range(-kind.off.aside, kind.off.aside) * DEG,
  };
  const sun = off ? at(off.r, off.angle) : { x: 0, y: 0 };

  const startAt = at(radius - t.start.fromRim, t.start.angle * DEG);
  const door = at(radius, PI / 2 - gate * DEG);
  const chain = (n: number, arc: number, way: { r: Span; spare: number }, turns: 1 | -1) => {
    const r = rng.range(...way.r);
    const step = arc / (n + way.spare);
    return Array.from({ length: n }, (_, i) => {
      const angle = -90 + turns * (step * (i + 1) + rng.range(-t.nudge.angle, t.nudge.angle));
      return at(r + rng.range(-t.nudge.r, t.nudge.r), angle * DEG);
    });
  };
  const right = chain(safe, 180 - gate, t.safe, 1);
  const left = chain(fast, 180 + gate, t.fast, -1);

  /** Leans the motion of the world at `p` toward `next`. */
  const place = (
    p: Point,
    next: Point,
    turns: 1 | -1,
    rest: Pick<Place, 'role' | 'ring' | 'value' | 'at' | 'arc'>,
  ): Omit<Place, 'look'> => {
    const polar = seenFrom(sun, p);
    const along = polar.angle + (turns * PI) / 2;
    const lean = turns * wrapPi(seenFrom(p, next).angle - along);
    return { ...polar, ...rest, turns, lean: clamp(lean, -t.lean * DEG, t.lean * DEG) };
  };
  const side = (points: Point[], way: 'safe' | 'fast', turns: 1 | -1) =>
    points.map((p, i) =>
      place(p, points[i + 1] ?? door, turns, {
        role: way === 'safe' ? 'outer' : 'inner',
        ring: t[way].ring,
        value: t.values[way][i]!,
        at: t.at.start + t.at.step * (i + 1),
        arc: ARCS[way][i],
      }),
    );

  const { start } = t;
  return {
    radius,
    gate: gate * DEG,
    star: { radius: rng.range(...kind.radius), heat: rng.range(...kind.heat), off },
    places: [
      place(startAt, right[0]!, 1, {
        role: 'start',
        ring: start.ring,
        value: t.values.start,
        at: t.at.start,
      }),
      ...side(right, 'safe', 1),
      ...side(left, 'fast', -1),
    ],
    rocks:
      traits.rocks === 'belt'
        ? crossing(rng, sun, [startAt, ...left, door])
        : corner(rng, [...left, door], 1 + right.length),
  };
}

/** A line of rocks that moves across the first or the last leg of the fast way as the ship comes by. */
function crossing(rng: Rng, sun: Point, way: Point[]): Board['rocks'] {
  const { belt, start, fast } = TUNING;
  const first = rng.chance(0.5);
  const from = first ? way[0]! : way.at(-2)!;
  const to = first ? way[1]! : way.at(-1)!;
  const leg = seenFrom(from, to);
  // The middle of what lies outside the rings.
  const middle = first ? (leg.r + start.ring - fast.ring) / 2 : (leg.r + fast.ring) / 2;
  const u = at(middle, leg.angle);
  const { r, angle } = seenFrom(sun, { x: from.x + u.x, y: from.y + u.y });
  const turns = rng.chance(0.5) ? 1 : -1;
  const when = TUNING.at.start + TUNING.at.step * (first ? 0.5 : way.length - 1.5);
  return {
    speed: belt.speed,
    turns,
    places: Array.from({ length: belt.rocks }, (_, i) => ({
      r: r + rng.range(-belt.spread, belt.spread),
      angle: angle + ((i - (belt.rocks - 1) / 2) * belt.step - turns * belt.speed * when) / r,
    })),
  };
}

/** A clump that hangs just outside a ring of the fast way, beside the good way out. `first`: number of its first world. */
function corner(rng: Rng, way: Point[], first: number): Board['rocks'] {
  const { clump, fast } = TUNING;
  const i = rng.int(0, way.length - 2);
  const out = seenFrom(way[i]!, way[i + 1]!).angle;
  const d = fast.ring + clump.out;
  const angle = out + (rng.chance(0.5) ? 1 : -1) * asin(clump.beside / d);
  return {
    about: first + i,
    speed: 0,
    turns: 1,
    // Side by side along the ring.
    places: Array.from({ length: clump.rocks }, (_, k) => ({
      r: d + rng.range(0, clump.uneven),
      angle: angle + ((k - (clump.rocks - 1) / 2) * clump.step) / d,
    })),
  };
}
