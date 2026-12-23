import { describe, expect, it } from 'vitest';
import type { BodySpec, FieldSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { hypot, lerp, makeRng } from '@/core';
import { transitSim, validateSpec } from '@/sim/transit';
import { passThroughLane } from './checks';
import { ARCHETYPES, generateSystem } from './index';
import { parEntryW } from './kit';
import { rippleDeflection } from './kit-g6';
import { lootTotals } from './pickups';
import { orbitBeta } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';
import {
  arcProblems,
  arcsAround,
  coast,
  enter,
  oneSwing,
  searchPlans,
  survived,
} from './testing-g6';

const SEEDS = 300;
const TIERS = [0, 0.35, 0.7, 1];
const CENTRE = 1;

const nodeFor = (seed: number, tier = TIERS[seed % TIERS.length]!) =>
  sampleNode('binaryBlackHole', seed, tier);
const cases = Array.from({ length: SEEDS }, (_, seed) => {
  const node = nodeFor(seed);
  const p = sampleParams(node);
  return { seed, p, w: parEntryW(p), spec: generateSystem(node, SAMPLE_CONTEXT) };
});

const holesOf = (s: SystemSpec) =>
  s.bodies.filter((b) => b.kind === 'blackHole') as [BodySpec, BodySpec];
const ripplesOf = (s: SystemSpec) =>
  s.fields.find((f): f is Extract<FieldSpec, { kind: 'gwave' }> => f.kind === 'gwave')!;

describe('binary black hole layout', () => {
  it('has two holes of the right size, speed and spacing', () => {
    for (const { seed, spec } of cases) {
      const [a, b] = holesOf(spec);
      const at = `seed ${seed}`;
      const separation = a.orbit!.a + b.orbit!.a;
      expect(holesOf(spec), at).toHaveLength(2);
      expect(separation, at).toBeGreaterThanOrEqual(60);
      expect(separation, at).toBeLessThanOrEqual(110);
      const ratio = b.radius / a.radius;
      expect(ratio, at).toBeGreaterThanOrEqual(0.6 - 1e-9);
      expect(ratio, at).toBeLessThanOrEqual(1 + 1e-9);
      for (const h of [a, b]) {
        expect(h.radius, at).toBeGreaterThan(5 - 1e-9);
        expect(h.radius, at).toBeLessThan(9 + 1e-9);
        expect(orbitBeta(h.orbit!), at).toBeLessThanOrEqual(0.45 + 1e-9);
        expect(h.collide).toBe('horizon');
        expect(h.anchor!.ringRadius).toBeCloseTo(5 * h.radius);
        expect(h.anchor!.minRadius).toBeCloseTo(1.6 * h.radius);
        expect(h.decay!.iscoRadius).toBeCloseTo(3 * h.radius);
        expect(h.spin!.zoneRadius).toBeCloseTo(4.5 * h.radius);
        expect(h.spin!.sense).toBe(h.orbit!.dir);
      }
      // Rings meet, but neither reaches into the other.
      const gap = separation - a.anchor!.ringRadius - b.anchor!.ringRadius;
      expect(gap, at).toBeGreaterThanOrEqual(-1e-9);
      expect(gap / separation, at).toBeLessThan(0.13);
      expect(spec.radius).toBeGreaterThanOrEqual(520);
      expect(spec.radius).toBeLessThanOrEqual(620);
      expect(spec.bodies.some((x) => x.kind === 'planet' || x.kind === 'star')).toBe(false);
      // The boulder in the quiet lane is the only other thing to swing around.
      expect(
        spec.bodies.filter((x) => x.anchor),
        at,
      ).toHaveLength(3);
      expect(validateSpec(spec), at).toEqual([]);
    }
  });

  it('keeps the holes opposite each other for the whole stage', () => {
    const [pa, pb] = [
      { x: 0, y: 0, vx: 0, vy: 0, radius: 0 },
      { x: 0, y: 0, vx: 0, vy: 0, radius: 0 },
    ];
    for (const { spec } of cases.slice(0, 40)) {
      const [a, b] = holesOf(spec);
      for (let t = 0; t < 240; t += 7.3) {
        transitSim.bodyState(spec, a.id, t, pa);
        transitSim.bodyState(spec, b.id, t, pb);
        expect(hypot(pa.x - pb.x, pa.y - pb.y)).toBeCloseTo(a.orbit!.a + b.orbit!.a, 4);
      }
    }
  });

  it('gets tighter and faster with the tier', () => {
    const mean = (tier: number, of: (s: SystemSpec) => number) => {
      let sum = 0;
      for (let s = 0; s < 40; s++) {
        // Straight from the generator: the shape does not depend on the slow lane checks.
        const node = nodeFor(s, tier);
        sum += of(ARCHETYPES.binaryBlackHole.generate(makeRng(node.seed), sampleParams(node)));
      }
      return sum / 40;
    };
    const separation = (s: SystemSpec) => holesOf(s)[0].orbit!.a + holesOf(s)[1].orbit!.a;
    const top = (s: SystemSpec) => Math.max(...holesOf(s).map((h) => orbitBeta(h.orbit!)));
    expect(mean(1, separation)).toBeLessThan(mean(0, separation) - 20);
    expect(mean(1, top)).toBeGreaterThan(mean(0, top) + 0.03);
  });

  it('has 0 to 2 rubble clumps, and exotic matter on the figure-eight and in the rubble', () => {
    const seen = new Set<number>();
    for (const { spec } of cases) {
      const rocks = spec.bodies.filter((b) => b.kind === 'asteroid' && !b.anchor);
      seen.add(Math.min(1, rocks.length));
      const exotic = spec.pickups.filter((k) => k.kind === 'exotic');
      expect(exotic.length).toBeGreaterThan(0);
      if (rocks.length) expect(exotic.length).toBeGreaterThan(1);
      const [a] = holesOf(spec);
      // One turns with the holes, inside their orbits.
      expect(exotic.some((k) => k.r < a.orbit!.a)).toBe(true);
    }
    expect(seen).toEqual(new Set([0, 1]));
  });
});

describe('pickups', () => {
  it('lie on arcs around both holes, turning opposite ways like a figure-eight', () => {
    for (const { spec } of cases) {
      const turns = holesOf(spec).map((h) => {
        const arcs = arcsAround(spec, h.id);
        expect(arcs.length).toBeGreaterThanOrEqual(2);
        expect(arcProblems(spec, h.id)).toEqual([]);
        return Math.sign(arcs[0]!.at(-1)!.angle0 - arcs[0]![0]!.angle0);
      });
      expect(turns[0]).toBe(-turns[1]!);
      const boulder = spec.bodies.find((b) => b.kind === 'asteroid' && b.anchor)!;
      expect(arcProblems(spec, boulder.id)).toEqual([]);
    }
  });

  it('that heal wait only deep in the discs or in the rubble', () => {
    for (const { spec } of cases) {
      const holes = holesOf(spec);
      const snacks = lootTotals(spec).snacks!;
      expect(snacks).toBeGreaterThanOrEqual(1);
      expect(snacks).toBeLessThanOrEqual(1.5);
      for (const k of spec.pickups.filter((k) => k.kind === 'snacks')) {
        if (k.body < 0) {
          const rocks = spec.bodies.filter((b) => b.kind === 'asteroid' && !b.anchor);
          expect(rocks.some((b) => Math.abs(b.orbit!.a - k.r) < 15)).toBe(true);
        } else {
          expect(holes.map((h) => h.id)).toContain(k.body);
          expect(k.r).toBe(arcsAround(spec, k.body)[0]![0]!.r);
        }
      }
    }
  });
});

describe('ripples', () => {
  it('turn a par ship by 2 to 4 degrees at most', () => {
    for (const { p, spec } of cases) {
      const f = ripplesOf(spec);
      const degrees = (rippleDeflection(spec, f, p) * 180) / Math.PI;
      expect(degrees).toBeGreaterThan(2);
      expect(degrees).toBeLessThan(4);
      expect(Math.abs(f.wavelength)).toBeGreaterThanOrEqual(90);
      expect(Math.abs(f.wavelength)).toBeLessThanOrEqual(140);
      expect(f.radius).toBe(spec.radius);
    }
  });

  it('turn with the pair and run outward for both senses of rotation', () => {
    for (const { spec } of cases.slice(0, 40)) {
      const f = ripplesOf(spec);
      const { dir, period } = holesOf(spec)[0].orbit!;
      expect(f.omega).toBeCloseTo((dir * 2 * Math.PI) / period);
      // Phase = 2 (angle - omega t) + 2 PI r / wavelength. A crest keeps its phase as r and t grow.
      const crestSpeed = (f.omega * f.wavelength) / Math.PI;
      expect(crestSpeed).toBeGreaterThan(0);
      expect(crestSpeed).toBeLessThan(C_SU);
    }
  });
});

describe('fairness, flown in the Transit sim', { timeout: 120_000 }, () => {
  it('has a lane that stays outside both anchor rings for the whole crossing at par speed', () => {
    const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    for (const { seed, p, w, spec } of cases) {
      const lane = passThroughLane(spec, p);
      const s = enter(spec, lane, w);
      while (s.outcome === null) {
        transitSim.step(s, { anchor: false, steer: 0, boost: false });
        for (const h of holesOf(spec)) {
          transitSim.bodyState(spec, h.id, s.t, at);
          const d = hypot(s.x - at.x, s.y - at.y);
          if (d <= h.anchor!.ringRadius) expect.fail(`seed ${seed} enters a ring`);
        }
      }
      expect(s.outcome).toBe('exited');
      expect(s.damageTaken).toBe(0);
    }
  });

  it('gives at least 4 seconds before any lane meets the path of a horizon', () => {
    for (const { w, spec } of cases) {
      const swept = Math.max(...holesOf(spec).map((h) => h.orbit!.a + h.radius));
      for (const { offset } of spec.entryLanes) {
        const reach = Math.sqrt(spec.radius ** 2 - offset ** 2) - 4 * C_SU * Math.tanh(w);
        expect(Math.hypot(offset, Math.max(0, reach))).toBeGreaterThan(swept);
      }
    }
  });

  it('lets at least 98% survive the centre lane, with no input and with one swing', () => {
    let idle = 0;
    let swing = 0;
    let gained = 0;
    for (const { w, spec } of cases) {
      if (survived(coast(enter(spec, CENTRE, w)))) idle++;
      const s = oneSwing(enter(spec, CENTRE, w));
      if (survived(s)) swing++;
      if (s.w > w + 0.1) gained++;
    }
    expect(idle / SEEDS).toBeGreaterThanOrEqual(0.98);
    expect(swing / SEEDS).toBeGreaterThanOrEqual(0.98);
    // The simplest swing there is should usually pay.
    expect(gained / SEEDS).toBeGreaterThan(0.7);
  });

  it('has a safe swing and a figure-eight on every seed, and an ace gain of 2.2 times par', () => {
    const seeds = 12;
    let total = 0;
    for (let seed = 0; seed < seeds; seed++) {
      // Such systems only appear in the inner galaxy. The last tiers leave little room below the speed cap.
      const node = nodeFor(seed, lerp(0.4, 0.75, seed / (seeds - 1)));
      const spec = generateSystem(node, SAMPLE_CONTEXT);
      const w = parEntryW(sampleParams(node));
      const s = oneSwing(enter(spec, CENTRE, w));
      expect(survived(s) && s.w > w, `seed ${seed}: safe swing`).toBe(true);
      const eights = searchPlans(spec, CENTRE, w, {
        grid: 0.05,
        // The reel makes a swing fast, so few of the tested release times lead to the second hole.
        beam: 120,
        eights: true,
        enough: 2.5 * SAMPLE_CONTEXT.dwPar,
      }).filter((plan) => plan.damage === 0);
      expect(eights.length, `seed ${seed}: figure-eight`).toBeGreaterThan(0);
      total += Math.max(...eights.map((plan) => plan.gain));
    }
    expect(total / seeds).toBeGreaterThan(2.2 * SAMPLE_CONTEXT.dwPar);
  });

  it('has a fallback that is just as fair', () => {
    for (const tier of [0.4, 0.6, 0.8, 1]) {
      const p = sampleParams(nodeFor(3, tier));
      const spec = ARCHETYPES.binaryBlackHole.fallback(p);
      const w = parEntryW(p);
      expect(survived(coast(enter(spec, CENTRE, w))), `idle, tier ${tier}`).toBe(true);
      const s = oneSwing(enter(spec, CENTRE, w));
      expect(survived(s) && s.w > w, `swing, tier ${tier}`).toBe(true);
    }
  });

  it.todo('certifies 40 seeds in at most 3 attempts (needs the certifier from B1)');
});
