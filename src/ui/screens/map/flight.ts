import type { ArchetypeId } from '@/contracts';
import { clusterLane } from './system-paint';

/**
 * How the ship flies through each kind of system, in the units of its painting (y points down). A flight
 * is what the game does: straight lines, and arcs round an anchor at the end of the tether.
 */

const TUNING = {
  /** Angle between two points of an arc. */
  step: 0.08,
  /** Points along the lane of a star cluster. */
  lanePoints: 48,
};

/** Where the flights start and end. A picture may be cut off just beyond. */
const [IN, OUT] = [-1.45, 1.4];

type Vec = readonly [number, number];
interface Round {
  at: Vec;
  r: number;
  /** Radius when it lets go, if the ship spirals in. */
  end?: number;
  /** 1 turns clockwise on the screen, -1 the other way. */
  way: 1 | -1;
  /** Whole turns on top of the way from the first line to the next. */
  laps?: number;
}
interface Flight {
  from: Vec;
  round: Round[];
  to: Vec;
}

const over = (at: Vec, r: number): Round => ({ at, r, way: 1 });
const under = (at: Vec, r: number): Round => ({ at, r, way: -1 });

const FLIGHTS: Record<Exclude<ArchetypeId, 'cluster'>, Flight> = {
  sunlike: { from: [IN, 0.5], round: [over([-0.12, -0.1], 0.74)], to: [OUT, -0.35] },
  redDwarf: { from: [IN, -0.3], round: [under([-0.32, 0.3], 0.64)], to: [OUT, -0.6] },
  hotJupiter: { from: [IN, -0.7], round: [under([-0.1, 0.1], 0.92)], to: [OUT, -0.4] },
  brownDwarf: { from: [IN, 0.1], round: [under([-0.06, 0.04], 0.84)], to: [OUT, -0.35] },
  // A figure of eight: round the far star, back between the two, round the near one.
  binary: {
    from: [IN, -0.8],
    round: [under([0.56, -0.4], 0.52), over([-0.52, 0.3], 0.6)],
    to: [IN, 0.75],
  },
  triple: {
    from: [IN, 0.7],
    round: [over([-0.64, -0.08], 0.54), under([0.22, 0.48], 0.44), over([0.72, -0.5], 0.38)],
    to: [OUT, 0.1],
  },
  redGiant: { from: [IN, 0.85], round: [over([0, 0.02], 1.02)], to: [OUT, 0.85] },
  blueGiant: { from: [IN, 0.45], round: [under([0, 0], 0.82)], to: [OUT, -0.55] },
  whiteDwarf: { from: [IN, 0.6], round: [over([0.06, 0.24], 1.04)], to: [OUT, 0.6] },
  protoDisk: { from: [IN, 0.45], round: [over([0.2, 0.35], 1.2)], to: [OUT, 0.15] },
  supernovaRemnant: { from: [IN, 0.6], round: [under([0, 0], 0.34)], to: [OUT, -0.5] },
  pulsar: { from: [IN, 0.3], round: [over([0, 0], 0.52)], to: [OUT, 0.7] },
  blackHole: {
    from: [IN, -0.5],
    round: [{ at: [0, 0], r: 0.96, end: 0.62, way: 1, laps: 1 }],
    to: [OUT, 0.8],
  },
  xrayBinary: { from: [IN, -0.65], round: [over([0.52, -0.38], 0.56)], to: [1.05, 0.85] },
  binaryBlackHole: {
    from: [IN, -0.8],
    round: [under([0.58, -0.42], 0.55), over([-0.54, 0.32], 0.6)],
    to: [IN, 0.8],
  },
  outpost: { from: [IN, 0.65], round: [over([-0.8, 0.5], 0.5)], to: [-0.6, 0.02] },
  sgrA: {
    from: [IN, -0.6],
    round: [{ at: [0, 0.02], r: 0.96, end: 0.66, way: 1 }],
    to: [-0.8, -0.3],
  },
};

/** Direction of the straight line that leaves one round and meets the next; a point is a round of no size. */
function heading(a: Vec, ra: number, b: Vec, rb: number): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return Math.atan2(dy, dx) + Math.asin((ra - rb) / Math.hypot(dx, dy));
}

function trace({ from, round, to }: Flight): Vec[] {
  const points: Vec[] = [from];
  let angle = 0;
  let last: Vec = from;
  let lastR = 0;
  for (const [i, { at, r, end = r, way, laps = 0 }] of round.entries()) {
    angle = heading(last, lastR, at, way * r);
    const next = round[i + 1];
    const away = heading(at, way * end, next?.at ?? to, next ? next.way * next.r : 0);
    const turn = Math.PI * 2;
    const sweep = ((((away - angle) * way) % turn) + turn) % turn;
    const total = sweep + laps * turn;
    const n = Math.ceil(total / TUNING.step);
    for (let k = 0; k <= n; k++) {
      const a = angle + (way * total * k) / n;
      const reach = way * (r + ((end - r) * k) / n);
      points.push([at[0] + reach * Math.sin(a), at[1] - reach * Math.cos(a)]);
    }
    last = at;
    lastR = way * end;
  }
  points.push(to);
  return points;
}

export function flightOf(id: ArchetypeId): Vec[] {
  if (id !== 'cluster') return trace(FLIGHTS[id]);
  return Array.from({ length: TUNING.lanePoints + 1 }, (_, i) => {
    const x = IN + ((OUT - IN) * i) / TUNING.lanePoints;
    return [x, clusterLane(x)];
  });
}
