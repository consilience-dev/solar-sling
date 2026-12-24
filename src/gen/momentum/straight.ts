import { SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, sin, TAU } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import type { momentum } from '@/sim';
import { GIANT_REACH, type Giant, type GiantKind, giantRocks } from './giants';

type Vec = [x: number, y: number, z: number];
type Point = momentum.FlightPickup;

const TUNING = {
  seed: 1,
  /**
   * One long bend that the engine can hold at full speed, 600 cu/s. It turns to the right and slowly leans over, by
   * `lean` turns from the first ring to the end, so that it climbs and comes out higher than it went in.
   */
  bend: { radius: 8000, from: 900, lean: 0.3, step: 10 },
  /** So far along the way each ring stands, cu. The last is the gate. */
  rings: [900, 1900, 3000, 4200, 5400, 6600],
  gate: 7700,
  radii: [115, 115, 115, 115, 115, 115],
  gateRadius: 140,
  /** Rocks beside the way, for the speed to be seen. None comes nearer to the way than `off`, from its surface. */
  rocks: { count: 130, off: [160, 460], radius: [16, 58], apart: 40, from: 350, tries: 30 },
  giants: [
    { kind: 'long', at: 2300, out: 620, turn: 0.45, radius: 190 },
    { kind: 'split', at: 4000, out: 680, turn: 0.95, radius: 210 },
    { kind: 'rubble', at: 5300, out: 760, turn: 0.35, radius: 230 },
    { kind: 'long', at: 8300, out: 800, turn: 0.1, radius: 260 },
  ] as { kind: GiantKind; at: number; out: number; turn: number; radius: number }[],
  /** Wisps on the line between rings. */
  wisps: { count: 5, at: [0.2, 0.8] },
  /** A careful pilot's time and a quarter more, s. */
  par: 60,
  room: 900,
};

type Ring = momentum.FlightGate & Required<Pick<momentum.FlightGate, 'normal'>>;

export interface StraightMap extends momentum.FlightLeg {
  id: string;
  /** Goes up with any change to the course. */
  version: number;
  gates: Ring[];
  destination: Ring & { name: string };
  bounds: momentum.FlightBounds;
  giants: Giant[];
  par: number;
  lineLength: number;
}

/** A place on the way, the way it goes there, and two directions square to it. */
interface Spot {
  at: Vec;
  way: Vec;
  right: Vec;
  up: Vec;
}

const plus = (a: Vec, b: Vec, k: number): Vec => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => plus([0, 0, 0], a, 1 / Math.sqrt(dot(a, a)));
const point = ([x, y, z]: Vec): Point => ({ x, y, z });
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The way, one spot every `step` cu, and on past the gate as far as the last giant. */
function drawWay(): Spot[] {
  const { bend, gate, giants } = TUNING;
  const most = Math.max(...giants.map((g) => g.at), gate) + bend.step;
  const spots: Spot[] = [];
  let at: Vec = [0, 0, 0];
  let way: Vec = [0, 0, 1];
  for (let s = 0; s <= most; s += bend.step) {
    const right = unit(cross([0, 1, 0], way));
    const up = cross(way, right);
    spots.push({ at, way, right, up });
    if (s >= bend.from) {
      const lean = (TAU * bend.lean * (s - bend.from)) / (gate - bend.from);
      const side = plus(plus([0, 0, 0], right, cos(lean)), up, sin(lean));
      way = unit(plus(way, side, bend.step / bend.radius));
    }
    at = plus(at, way, bend.step);
  }
  return spots;
}

/**
 * Six wide rings on one long bend. A pilot who never lets go of the engine reaches full speed on it and still takes
 * them all, so it is where to learn to aim at speed, and that nothing slows the ship down.
 */
export function makeStraight(density = 1): StraightMap {
  const { seed, bend, gate, gateRadius, radii, wisps, room } = TUNING;
  const spots = drawWay();
  const on = (s: number): Spot => spots[Math.round(s / bend.step)]!;
  const beside = ({ at, right, up }: Spot, out: number, turn: number): Vec =>
    plus(plus(at, right, out * cos(TAU * turn)), up, out * sin(TAU * turn));
  const ring = (s: number, radius: number): Ring => {
    const { at, way } = on(s);
    return { ...point(at), radius, normal: way };
  };
  const gates = TUNING.rings.map((s, i) => ring(s, radii[i]!));
  const stops = [0, ...TUNING.rings, gate];
  const line = spots.slice(0, gate / bend.step + 1).map((s) => s.at);
  const rocks: momentum.FlightRock[] = [];
  const shapes = TUNING.giants.map(({ kind, at, out, turn, radius }): Giant => {
    const spot = on(at);
    const balls = giantRocks(kind, point(beside(spot, out, turn)), radius, spot.up);
    const first = rocks.length;
    rocks.push(...balls);
    return { kind, rocks: balls.map((_, i) => first + i) };
  });
  const clear = TUNING.giants.map(({ kind, at, out, turn, radius }) => {
    return { at: beside(on(at), out, turn), radius: radius * GIANT_REACH[kind] };
  });
  const rng = makeRng(derive(seed, 'momentum-straight'));
  const { count, off, radius: size, apart, from, tries } = TUNING.rocks;
  const small: { at: Vec; radius: number }[] = [];
  const far = (a: Vec, b: Vec): number => Math.sqrt(dot(plus(a, b, -1), plus(a, b, -1)));
  for (let i = 0; i < Math.round(count * density); i++) {
    for (let k = 0; k < tries; k++) {
      const radius = rng.range(size[0]!, size[1]!);
      const out = radius + SHIP_RADIUS_CU + rng.range(off[0]!, off[1]!);
      const at = beside(on(rng.range(from, gate)), out, rng.float());
      const isFree =
        [...clear, ...small].every((o) => far(o.at, at) > o.radius + radius + apart) &&
        line.every((p) => far(p, at) > radius + SHIP_RADIUS_CU + off[0]!);
      if (!isFree) continue;
      small.push({ at, radius });
      rocks.push({ ...point(at), radius, vx: 0, vy: 0, vz: 0 });
      break;
    }
  }
  const span = (axis: 0 | 1 | 2): [number, number] => {
    const all = line.map((p) => p[axis]);
    return [Math.min(...all) - room, Math.max(...all) + room];
  };
  return {
    id: 'straight',
    version: 1,
    seed: 0,
    length: Math.max(...line.map((p) => p[2])),
    lineLength: gate,
    par: TUNING.par,
    isSafe: true,
    bounds: { x: span(0), y: span(1), z: span(2) },
    gates,
    destination: { ...ring(gate, gateRadius), name: 'The Long Bend' },
    rocks,
    giants: shapes,
    wisps: stops.slice(1).flatMap((to, i) => {
      const [a, b] = wisps.at as [number, number];
      return Array.from({ length: wisps.count }, (_, k) => {
        const share = a + ((b - a) * k) / (wisps.count - 1);
        return point(on(stops[i]! + (to - stops[i]!) * share).at);
      });
    }),
    orbs: [],
  };
}
