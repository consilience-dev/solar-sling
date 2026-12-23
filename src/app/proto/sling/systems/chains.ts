/** The places of the seven bodies: one plan for every system of the prototype, with room for small changes. */
import { PI } from '@/core';
import type { Place } from './layout';

const DEG = PI / 180;

export const GATE_BEARING = 0;

const TUNING = {
  /** Angles are degrees round the star, 0 to the right, -90 where the ship comes in. */
  start: { angle: -86, lean: 23, fromRim: 90 },
  outer: { angles: [-40, 9, 58], leans: [24, 24, 0], values: [0.2, 0.2, 0.25] },
  inner: {
    angles: [-132, -182, -230],
    leans: [25, 19, -24],
    /** Distance from the star beyond that of the chain, su. */
    out: [8, 0, 12],
    values: [0.3, 0.3, 0.35],
  },
  ring: { outer: 48, inner: 43 },
  /** Seconds of system time at which a ship at an ordinary pace is there. */
  at: { start: 3, chain: [8, 13, 18] },
};

export interface ChainPlan {
  /** Radius of the stage, su. */
  radius: number;
  /** Distances of the two chains from the star, su. */
  outer: number;
  inner: number;
  /** What the first body pays. */
  first: number;
  /** What the seven bodies are: start, outer chain, inner chain. */
  looks: ReadonlyArray<Place['look']>;
  /** Shifts a body along its circle, rad. */
  nudge?: () => number;
}

/** The start and the outer chain, in order, among the places below. */
export const SAFE_ROUTE = [0, 1, 2, 3];

const ARCS: Array<Place['arc']> = [
  undefined,
  // The easy chain: some fuel after the first sling, one charge after the second.
  { kind: 'fuel', count: 4 },
  { kind: 'boost', count: 1 },
  undefined,
  // The tight one: more of both, right at the shortest line.
  { kind: 'fuel', count: 7, tight: true },
  { kind: 'boost', count: 2, tight: true },
  undefined,
];

export function twoChains(plan: ChainPlan): Place[] {
  const { radius, first, outer, inner, looks, nudge = () => 0 } = plan;
  const t = TUNING;
  const places: Array<Omit<Place, 'look' | 'arc'>> = [
    {
      role: 'start',
      r: radius - t.start.fromRim,
      ring: t.ring.outer,
      value: first,
      at: t.at.start,
      angle: t.start.angle * DEG,
      turns: 1,
      lean: t.start.lean * DEG,
    },
    ...t.outer.angles.map((angle, i) => ({
      role: 'outer' as const,
      r: outer,
      ring: t.ring.outer,
      value: t.outer.values[i]!,
      at: t.at.chain[i]!,
      angle: angle * DEG + nudge(),
      turns: 1 as const,
      lean: t.outer.leans[i]! * DEG,
    })),
    ...t.inner.angles.map((angle, i) => ({
      role: 'inner' as const,
      r: inner + t.inner.out[i]!,
      ring: t.ring.inner,
      value: t.inner.values[i]!,
      at: t.at.chain[i]!,
      angle: angle * DEG + nudge(),
      turns: -1 as const,
      lean: t.inner.leans[i]! * DEG,
    })),
  ];
  return places.map((place, i) => ({ ...place, look: looks[i % looks.length]!, arc: ARCS[i] }));
}
