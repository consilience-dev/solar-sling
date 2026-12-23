/** The rules of feel pass 1, section 1, on every archetype that is laid out with `layChains`. */
import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '@/contracts/galaxy';
import { C_SU } from '@/contracts/units';
import { atanh, hypot, makeRng, PI, tanh } from '@/core';
import { castChains } from './cast';
import { type Chains, chainGain, hop, layChains } from './chains';
import { ARCHETYPES } from './index';
import {
  addBody,
  createDraft,
  type Draft,
  entryLanes,
  gainUnit,
  makeAsteroid,
  makeStar,
  parEntryW,
} from './kit';
import { orbitBeta, radialExtent } from './rails';
import { sampleNode, sampleParams } from './testing';

const SEEDS = 60;
const DEG = PI / 180;
const cast = { planet: 5, giant: 1, asteroid: 3, comet: 1, wreck: 1 };

interface Sample {
  d: Draft;
  chains: Chains;
}

const draft = (seed: number, radius: number) => {
  const p = sampleParams(sampleNode('sunlike', seed, (seed % 5) / 4));
  const d = createDraft(makeRng(seed), p, 'sunlike', { radius });
  const star = makeStar(makeRng(seed), { name: 'star', radius: 18, tempK: 5800, mass: 1 });
  addBody(d, star);
  return d;
};
const least = 45;
const samples: Sample[] = Array.from({ length: SEEDS }, (_, seed) => {
  const d = draft(seed, 450 + (seed % 5) * 12);
  const chains = castChains(d, makeRng(seed + 1000), { least, cast });
  if (!chains) throw new Error(`seed ${seed}: no room for chains`);
  return { d, chains };
});

/** Where a body is at time t, in the frame where everything turns counter-clockwise. */
const peg = (d: Draft, chains: Chains, id: number, t: number) => {
  const b = d.bodies[id]!;
  const { a, meanAnomaly0, period } = b.orbit!;
  const angle = d.dir * (d.dir * meanAnomaly0 + (d.dir * 2 * PI * t) / period);
  expect(chains.times.has(id)).toBe(true);
  return { a, angle, ring: b.anchor!.ringRadius };
};
const link = ({ d, chains }: Sample, from: number, to: number) =>
  hop(peg(d, chains, from, chains.times.get(from)!), peg(d, chains, to, chains.times.get(to)!));
const ids = (list: Chains['inner']) => list.map((b) => b.id);
const pairsOf = (list: number[]) => list.slice(1).map((id, i) => [list[i]!, id] as const);

describe('layChains', () => {
  it('lays 9 to 14 bodies with rings, the star included', () => {
    for (const { d } of samples) {
      expect(d.bodies.length).toBeGreaterThanOrEqual(9);
      expect(d.bodies.length).toBeLessThanOrEqual(14);
      for (const b of d.bodies.slice(1)) {
        expect(b.anchor!.ringRadius).toBeGreaterThanOrEqual(20);
        expect(b.anchor!.ringRadius).toBeLessThanOrEqual(28);
        expect(b.anchor!.minRadius).toBeGreaterThanOrEqual(4);
        expect(b.anchor!.minRadius).toBeGreaterThan(b.radius);
      }
    }
  });

  it('puts the next ring 60 to 140 su on, within 25 degrees except on the way in', () => {
    for (const s of samples) {
      const { gates, outer, inner, crossing } = s.chains;
      const wayIn = pairsOf([gates[1]!.id, ...ids(inner)]);
      const wayOut = [
        [inner.at(-1)!.id, crossing.id] as const,
        ...pairsOf([gates[2]!.id, ...ids(outer)]),
        [gates[0]!.id, gates[1]!.id] as const,
      ];
      for (const [from, to] of [...wayIn, ...wayOut]) {
        const { gap } = link(s, from, to);
        expect(gap).toBeGreaterThanOrEqual(60 - 1e-6);
        expect(gap).toBeLessThanOrEqual(140 + 1e-6);
      }
      expect(link(s, gates[1]!.id, inner[0]!.id).off).toBeLessThan(25 * DEG);
      for (const [from, to] of wayOut) expect(link(s, from, to).off).toBeLessThan(25 * DEG);
      // The way further in is the brave one: 35 degrees at most.
      for (const [from, to] of wayIn) expect(link(s, from, to).off).toBeLessThan(35 * DEG);
    }
  });

  it('gives every lane a ring within 100 su of its start when a ship at par gets there', () => {
    for (const { d, chains } of samples) {
      const speed = C_SU * tanh(parEntryW(d.p));
      for (const { offset } of entryLanes(d.radius, d.centreLane)) {
        const y0 = -Math.sqrt(d.radius * d.radius - offset * offset);
        const near = chains.gates.some((b) => {
          const { a, angle, ring } = peg(d, chains, b.id, chains.times.get(b.id)!);
          const [x, y] = [a * Math.cos(d.dir * angle), a * Math.sin(d.dir * angle)];
          if (Math.abs(x - offset) >= ring) return false;
          const enter = y - Math.sqrt(ring * ring - (x - offset) ** 2) - y0;
          return enter <= 100 && enter / speed < 3 * 1.5;
        });
        expect(near).toBe(true);
      }
    }
  });

  it('goes deeper on the inner chain than on the outer one', () => {
    const lowest = (list: Chains['inner']) => Math.min(...list.map((b) => b.orbit!.a));
    for (const { chains } of samples) {
      expect(lowest(chains.inner)).toBeLessThan(lowest(chains.outer));
      expect(chains.outer).toContain(chains.crossing);
    }
  });

  it('offers 2 pars of gain together, at most 0.35 on one body, and less when the centre moves', () => {
    for (const { d } of samples) {
      const moving = d.bodies.slice(1);
      expect(chainGain(moving) / gainUnit(d.p)).toBeCloseTo(2, 3);
      for (const b of moving) {
        expect(atanh(orbitBeta(b.orbit!)) / gainUnit(d.p)).toBeLessThanOrEqual(0.35 + 1e-9);
      }
    }
  });

  it('keeps rings on one orbit apart, and every ring inside the stage and out of the centre', () => {
    for (const { d } of samples) {
      const moving = d.bodies.slice(1);
      for (const a of moving) {
        expect(a.orbit!.a - a.anchor!.ringRadius).toBeGreaterThanOrEqual(least);
        expect(a.orbit!.a + a.anchor!.ringRadius).toBeLessThan(d.radius);
        for (const b of moving) {
          if (b.id <= a.id) continue;
          const rings = a.anchor!.ringRadius + b.anchor!.ringRadius;
          if (a.orbit!.a !== b.orbit!.a) {
            expect(Math.abs(a.orbit!.a - b.orbit!.a)).toBeGreaterThanOrEqual(rings);
            continue;
          }
          const at = (o: typeof a) => {
            const m = o.orbit!.meanAnomaly0;
            return { x: o.orbit!.a * Math.cos(m), y: o.orbit!.a * Math.sin(m) };
          };
          expect(hypot(at(a).x - at(b).x, at(a).y - at(b).y)).toBeGreaterThan(rings);
        }
      }
    }
  });

  it('keeps to permitted bands and out of the way of bodies that are already there', () => {
    const bands = [
      [340, 464],
      [120, 300],
    ] as const;
    let laid = 0;
    for (let seed = 0; seed < 20; seed++) {
      const d = draft(seed, 480);
      const rng = makeRng(seed);
      const make = () => makeAsteroid(rng, 'rock', 2);
      if (!layChains(d, rng, { least, bands, make, firstOff: 0.8 })) continue;
      laid++;
      for (const b of d.bodies.slice(1)) {
        const { lo, hi } = radialExtent(d.bodies, b.id);
        const ring = b.anchor!.ringRadius;
        expect(bands.some(([from, to]) => lo - ring >= from && hi + ring <= to)).toBe(true);
      }
    }
    expect(laid).toBeGreaterThan(17);
  });

  it('moves the centre lane and its gate as far beside the middle as asked', () => {
    for (let seed = 0; seed < 10; seed++) {
      const d = draft(seed, 470);
      const chains = castChains(d, makeRng(seed), { least, cast, beside: 55 })!;
      expect(d.centreLane).toBe(-55 * d.dir);
      const gate = chains.gates[1]!;
      const { a, angle, ring } = peg(d, chains, gate.id, chains.times.get(gate.id)!);
      expect(Math.abs(a * Math.cos(d.dir * angle) - d.centreLane!)).toBeLessThan(ring);
    }
  });

  it('adds nothing when there is no room', () => {
    const d = draft(1, 480);
    const rng = makeRng(1);
    const make = () => makeAsteroid(rng, 'rock', 2);
    expect(layChains(d, rng, { least, bands: [[400, 410]], make })).toBeNull();
    expect(d.bodies).toHaveLength(1);
  });
});

it.each<ArchetypeId>(['sunlike', 'redDwarf', 'brownDwarf', 'hotJupiter', 'binary', 'outpost'])(
  '%s nearly always gets chains, not its fixed layout',
  (id) => {
    let chained = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const p = sampleParams(sampleNode(id, seed, (seed % 5) / 4));
      const pegs = ARCHETYPES[id].generate(makeRng(seed), p).bodies.filter((b) => b.anchor).length;
      expect(pegs).toBeLessThanOrEqual(14);
      if (pegs >= 9) chained++;
    }
    expect(chained / SEEDS).toBeGreaterThan(0.95);
  },
);

it.each<ArchetypeId>(['sunlike', 'redDwarf', 'brownDwarf', 'hotJupiter', 'binary', 'outpost'])(
  '%s falls back to a chain layout as well',
  (id) => {
    for (let seed = 0; seed < 20; seed++) {
      const p = sampleParams(sampleNode(id, seed, (seed % 5) / 4));
      const { bodies } = ARCHETYPES[id].fallback(p);
      expect(bodies.filter((b) => b.anchor).length).toBeGreaterThanOrEqual(9);
    }
  },
);
