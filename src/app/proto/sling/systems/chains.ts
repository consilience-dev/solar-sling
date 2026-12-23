/** The places of the seven bodies: one plan for every system of the prototype, with room for small changes. */
import { PI } from '@/core';
import type { Place } from './layout';

const DEG = PI / 180;

/** Slightly to the side the outer chain comes from, so that both chains end facing it. */
export const GATE_BEARING = -10 * DEG;

const TUNING = {
  /** Angles are degrees round the star, 0 to the right, -90 where the ship comes in. */
  /** The first ring reaches this close to where the ship comes in, su. */
  start: { angle: -86, lean: 20, fromRim: 90 },
  outer: { angles: [-43, 3, 50], leans: [21, 21, 0], values: [0.2, 0.2, 0.25] },
  inner: { angles: [-34, 27], leans: [21, 0], values: [0.3, 0.35], closer: 18 },
  back: { angle: 192, lean: 21, closer: 20 },
  backValue: 0.2,
  ring: { outer: 48, inner: 43 },
  /** Seconds of system time at which a ship at an ordinary pace is there. */
  at: { start: 3, outer: [8, 13, 18], inner: [8, 13], back: 20 },
};

export interface ChainPlan {
  /** Radius of the stage, su. */
  radius: number;
  /** Distances of the two chains from the star, su. */
  outer: number;
  inner: number;
  /** What the first body pays. */
  first: number;
  /** What the seven bodies are: start, outer chain, inner chain, the one on the empty side. */
  looks: ReadonlyArray<Place['look']>;
  /** Shifts a body along its circle, rad. */
  nudge?: () => number;
}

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

export function twoChains({
  radius,
  first,
  outer,
  inner,
  looks,
  nudge = () => 0,
}: ChainPlan): Place[] {
  const t = TUNING;
  const wide = { r: outer, ring: t.ring.outer };
  const near = { ring: t.ring.inner };
  const places: Array<Omit<Place, 'look' | 'arc'>> = [
    {
      ...wide,
      role: 'start',
      r: radius - t.start.fromRim,
      value: first,
      at: t.at.start,
      angle: t.start.angle * DEG,
      lean: t.start.lean * DEG,
    },
    ...t.outer.angles.map((angle, i) => ({
      ...wide,
      role: 'outer' as const,
      value: t.outer.values[i]!,
      at: t.at.outer[i]!,
      angle: angle * DEG + nudge(),
      lean: t.outer.leans[i]! * DEG,
    })),
    ...t.inner.angles.map((angle, i) => ({
      ...near,
      role: 'inner' as const,
      r: inner - i * t.inner.closer,
      value: t.inner.values[i]!,
      at: t.at.inner[i]!,
      angle: angle * DEG + nudge(),
      lean: t.inner.leans[i]! * DEG,
    })),
    {
      ...wide,
      r: outer - t.back.closer,
      role: 'return',
      value: t.backValue,
      at: t.at.back,
      angle: t.back.angle * DEG,
      lean: t.back.lean * DEG,
    },
  ];
  return places.map((place, i) => ({ ...place, look: looks[i % looks.length]!, arc: ARCS[i] }));
}
