import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS, type ArchetypeId } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import { atanh, hypot } from '@/core';
import { transitSim } from '@/sim/transit';
import {
  closestApproach,
  entryRapidities,
  laneIsClear,
  laneMisses,
  passThroughLane,
} from './checks';
import { ARCHETYPES, generateSystem, homeSystem, systemProblems } from './index';
import { maxBeta, radialExtent } from './rails';

const { bodyState } = transitSim;
const still = () => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

const SEEDS = 300;
/**
 * Chains have up to 14 bodies, and some kinds fly test runs through every layout. That takes up to 25 s alone
 * and twice as long on CI, where other test files share the CPU.
 */
const SEEDS_TIMEOUT_MS = 90_000;
const TIERS = [0, 0.35, 0.7, 1];
const make = (id: ArchetypeId, seed: number, tier = TIERS[seed % TIERS.length]) =>
  generateSystem(sampleNode(id, seed, tier), SAMPLE_CONTEXT);

describe.each(ARCHETYPE_IDS)('%s', (id) => {
  it(
    `gives a valid system for ${SEEDS} seeds`,
    () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const node = sampleNode(id, seed, TIERS[seed % TIERS.length]);
        const spec = generateSystem(node, SAMPLE_CONTEXT);
        expect(systemProblems(spec, sampleParams(node)), `seed ${seed}`).toEqual([]);
        expect(spec.archetype).toBe(id);
        expect(spec.nodeId).toBe(node.id);
      }
    },
    SEEDS_TIMEOUT_MS,
  );

  it(
    'has a valid fallback at every tier and for extreme par gains',
    () => {
      for (const tier of [0, 0.25, 0.5, 0.75, 1]) {
        for (const boostFactor of [0, 1, 3]) {
          for (let seed = 0; seed < 30; seed++) {
            const node = { ...sampleNode(id, seed, tier), boostFactor };
            const p = sampleParams(node);
            expect(systemProblems(ARCHETYPES[id].fallback(p), p), `tier ${tier}`).toEqual([]);
          }
        }
      }
    },
    SEEDS_TIMEOUT_MS,
  );

  it('is deterministic, and a new attempt gives a new layout', () => {
    const node = sampleNode(id, 7);
    const again = () => generateSystem(node, SAMPLE_CONTEXT);
    expect(again()).toEqual(again());
    expect(generateSystem(node, { ...SAMPLE_CONTEXT, attempt: 1 })).not.toEqual(again());
  });

  it('survives JSON, so it can cross to the worker and into fixtures', () => {
    const spec = make(id, 3);
    expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
  });

  // Slow and independent of the shortcuts in checks.ts.
  it('keeps bodies apart and pickups free when watched over time', () => {
    for (let seed = 0; seed < 6; seed++) {
      const spec = make(id, seed);
      const at = still();
      const touching = new Set<string>();
      for (let t = 0; t < 120; t += 0.5) {
        const pos = spec.bodies.map((b) => ({ ...bodyState(spec, b.id, t, at) }));
        for (const a of spec.bodies) {
          if (a.collide === 'none') continue;
          const pa = pos[a.id]!;
          for (const b of spec.bodies) {
            if (b.id <= a.id || b.collide === 'none') continue;
            const pb = pos[b.id]!;
            const apart = hypot(pa.x - pb.x, pa.y - pb.y) - a.radius - b.radius;
            if (apart <= 0) touching.add(`${a.name} and ${b.name}`);
          }
          for (const k of spec.pickups) {
            const host = k.body < 0 ? { x: 0, y: 0 } : pos[k.body]!;
            const angle = k.angle0 + k.angVel * t;
            const x = host.x + k.r * Math.cos(angle);
            const y = host.y + k.r * Math.sin(angle);
            if (hypot(x - pa.x, y - pa.y) <= a.radius) touching.add(`${a.name}, pickup ${k.id}`);
          }
        }
      }
      expect([...touching], `seed ${seed}`).toEqual([]);
    }
  });
});

describe('variety', () => {
  // The finale is a fixed arena: its stage never changes size, only its S-stars, pods and colours do.
  it.each(ARCHETYPE_IDS)('%s changes from seed to seed', (id) => {
    const specs = Array.from({ length: 40 }, (_, seed) => make(id, seed, 0.5));
    const distinct = (of: (s: SystemSpec) => unknown) => new Set(specs.map(of)).size;
    expect(distinct((s) => s.bodies.length)).toBeGreaterThan(1);
    if (id !== 'sgrA') expect(distinct((s) => Math.round(s.radius / 10))).toBeGreaterThan(4);
    expect(distinct((s) => `${s.backdrop.palette}+${s.backdrop.accent}`)).toBeGreaterThan(1);
  });

  it('turns both ways', () => {
    const dirs = Array.from(
      { length: 40 },
      (_, seed) => make('sunlike', seed).bodies.find((b) => b.orbit)!.orbit!.dir,
    );
    expect(new Set(dirs)).toEqual(new Set([1, -1]));
  });
});

describe('homeSystem', () => {
  const homeNode = (seed: number, tier = 0) => ({
    ...sampleNode('sunlike', seed, tier),
    layer: 0,
  });
  const home = (seed: number) => homeSystem(homeNode(seed), SAMPLE_CONTEXT);
  const { startW, endParW, diskLayers, diskLayersSnack } = DEFAULT_BALANCE.run;
  /** Par gain per layer of a full trip and of a short one. */
  const PARS = [diskLayers, diskLayersSnack].map((n) => (endParW - startW) / (n + 2));

  it('is valid and has the same layout for every seed', () => {
    const layout = (s: SystemSpec) => ({
      bodies: s.bodies.map((b) => [b.kind, b.radius, b.orbit, b.anchor, b.scoop]),
      pickups: s.pickups,
      radius: s.radius,
    });
    for (const dwPar of PARS) {
      const ctx = { ...SAMPLE_CONTEXT, dwPar };
      const first = homeSystem(homeNode(0), ctx);
      for (let seed = 0; seed < 20; seed++) {
        // The map may give the first node a tier a little above 0.
        const node = homeNode(seed, seed % 2 ? 0.05 : 0);
        const spec = homeSystem(node, ctx);
        const p = { ...sampleParams(node), dwPar };
        expect(systemProblems(spec, p, { scriptedLane: true })).toEqual([]);
        expect(layout(spec)).toEqual(layout(first));
      }
    }
    expect(home(1).backdrop.seed).not.toBe(home(0).backdrop.seed);
    expect(home(1).bodies[0]!.visual).not.toEqual(home(0).bodies[0]!.visual);
    expect(home(0).hazards).toEqual([]);
  });

  it('is a chain of small gains like every other system', () => {
    for (const dwPar of PARS) {
      const { bodies } = homeSystem(homeNode(1), { ...SAMPLE_CONTEXT, dwPar });
      const pegs = bodies.filter((b) => b.anchor);
      expect(pegs.length).toBeGreaterThanOrEqual(9);
      expect(pegs.length).toBeLessThanOrEqual(14);
      const gains = pegs.map((b) => atanh(maxBeta(bodies, b.id)) / dwPar);
      expect(Math.max(...gains)).toBeLessThanOrEqual(0.35 + 1e-9);
      expect(gains.reduce((sum, g) => sum + g, 0)).toBeCloseTo(2, 3);
    }
  });

  it('is mostly planets, one of them a gas giant with fuel to skim', () => {
    const pegs = home(1).bodies.filter((b) => b.orbit);
    const classes = pegs.flatMap((b) => (b.visual.type === 'planet' ? [b.visual.class] : []));
    expect(classes.length).toBeGreaterThan(pegs.length / 2);
    expect(new Set(classes).size).toBeGreaterThanOrEqual(5);
    const giant = pegs.find((b) => b.visual.type === 'planet' && b.visual.class === 'gasGiant');
    expect(giant?.scoop?.resource).toBe('fuel');
  });

  it('has a ring within 100 su of the start of every lane', () => {
    const spec = home(1);
    for (const { offset } of spec.entryLanes) {
      const y = -Math.sqrt(spec.radius ** 2 - offset ** 2);
      const gaps = spec.bodies.map((b) => {
        const s = bodyState(spec, b.id, 0, still());
        return b.anchor ? hypot(s.x - offset, s.y - y) - b.anchor.ringRadius : spec.radius;
      });
      expect(Math.min(...gaps)).toBeLessThan(100);
    }
  });
});

describe('checks', () => {
  const node = sampleNode('sunlike', 1);
  const p = sampleParams(node);
  const spec = () => structuredClone(generateSystem(node, SAMPLE_CONTEXT));

  it('notices rings that overlap', () => {
    const s = spec();
    const { orbit } = s.bodies[1]!;
    s.bodies[2]!.orbit = { ...orbit!, a: orbit!.a + 10 };
    expect(systemProblems(s, p).join()).toMatch(/overlap|collide/);
  });

  it('notices a pickup inside a body', () => {
    const s = spec();
    Object.assign(s.pickups[0]!, { body: 0, r: 5 });
    expect(systemProblems(s, p).join()).toMatch(/inside/);
  });

  it('notices missing loot', () => {
    const s = spec();
    s.pickups = s.pickups.filter((k) => k.kind !== 'fuel');
    expect(systemProblems({ ...s, pickups: s.pickups.map((k, id) => ({ ...k, id })) }, p)).toEqual([
      expect.stringMatching(/^fuel on offer/),
    ]);
  });

  it('notices blocked lanes, for bodies and for every damaging hazard', () => {
    const s = spec();
    s.bodies = [s.bodies[0]!];
    s.pickups = [];
    s.entryLanes[1]!.offset = 0;
    const w = entryRapidities(p)[2]!;
    // The star at the centre blocks only the centre lane.
    expect([0, 1, 2].map((lane) => laneIsClear(s, lane, w))).toEqual([true, false, true]);
    expect(passThroughLane(s, p)).toBe(0);
    // A heat zone that reaches the outer lanes cooks a slow ship, not a fast one.
    const cool = s.bodies[0]!.heat;
    s.bodies[0]!.heat = { radius: 0.7 * s.radius, rate: 0.6 };
    expect(laneIsClear(s, 0, 0.3)).toBe(false);
    s.bodies[0]!.heat = { radius: 0.7 * s.radius, rate: 0.1 };
    expect(laneIsClear(s, 0, 3)).toBe(true);
    s.bodies[0]!.heat = cool;
    const r = 0.6 * s.radius;
    const rocks = Array.from({ length: 200 }, (_, i) => ({ r, angle0: i * 0.0315, radius: 6 }));
    s.hazards = [{ kind: 'belt', body: 0, rRef: r, angVelRef: 0.1, dir: 1, damage: 1, rocks }];
    expect(passThroughLane(s, p)).toBe(-1);
    s.hazards = [
      {
        kind: 'beam',
        body: 0,
        count: 2,
        halfWidth: 1.6,
        innerRadius: 0,
        length: 600,
        angVel: 0,
        phase0: 0,
        damage: 1,
        stunSeconds: 1,
      },
    ];
    expect(passThroughLane(s, p)).toBe(-1);
    const events = Array.from({ length: 60 }, (_, i) => ({
      t0: i,
      warn: 1,
      angle: 0,
      halfWidth: 3.2,
      speed: 60,
      range: 600,
      thickness: 6,
    }));
    s.hazards = [{ kind: 'flare', body: 0, damage: 1, events }];
    expect(passThroughLane(s, p)).toBe(-1);
  });
});

// Slow ships are where a hit can hide between the speeds a lane is tested at.
it.each(['hotJupiter', 'brownDwarf'] as const)(
  '%s: prefers layouts whose default lane is safe between the tested speeds too',
  (id) => {
    let flawed = 0;
    for (let seed = 0; seed < 60; seed++) {
      const node = sampleNode(id, seed, 0);
      if (laneMisses(generateSystem(node, SAMPLE_CONTEXT), sampleParams(node), 1) > 0) flawed++;
    }
    // Taking the first valid layout leaves 37 for hotJupiter and 16 for brownDwarf.
    expect(flawed).toBeLessThanOrEqual(8);
  },
);

describe('rails', () => {
  it('keeps an eccentric orbit inside its radial extent and under its top speed', () => {
    const s = generateSystem(sampleNode('sunlike', 2), SAMPLE_CONTEXT);
    const bodies = s.bodies;
    bodies[1]!.orbit!.e = 0.6;
    const { lo, hi } = radialExtent(bodies, 1);
    const period = bodies[1]!.orbit!.period;
    const at = still();
    let near = Infinity;
    let far = 0;
    let fastest = 0;
    let last = { ...bodyState(s, 1, 0, at) };
    const n = 4000;
    for (let i = 1; i <= n; i++) {
      bodyState(s, 1, (i * period) / n, at);
      const d = hypot(at.x, at.y);
      near = Math.min(near, d);
      far = Math.max(far, d);
      fastest = Math.max(fastest, (hypot(at.x - last.x, at.y - last.y) * n) / period / 60);
      last = { ...at };
    }
    expect(near).toBeCloseTo(lo, 1);
    expect(far).toBeCloseTo(hi, 1);
    expect(fastest).toBeCloseTo(maxBeta(bodies, 1), 3);
    expect(closestApproach(s, 0, 1)).toBeCloseTo(lo, 1);
  });
});

describe('archetype character', () => {
  const all = (id: ArchetypeId) => Array.from({ length: 30 }, (_, seed) => make(id, seed));

  it('hotJupiter: the giant skims the star in the heat and outruns everything', () => {
    for (const s of all('hotJupiter')) {
      const [star, giant, ...rest] = s.bodies;
      const ratio = giant!.orbit!.a / star!.radius;
      expect(ratio).toBeGreaterThan(1.6);
      expect(ratio).toBeLessThan(1.95);
      expect(giant!.orbit!.a).toBeLessThan(star!.heat!.radius);
      const speed = maxBeta(s.bodies, 1);
      for (const b of rest) expect(speed).toBeGreaterThan(1.5 * maxBeta(s.bodies, b.id));
    }
  });

  it('binary: the suns stay opposite each other and planets keep to stable orbits', () => {
    for (const s of all('binary')) {
      const [a, b, ...planets] = s.bodies.map((x) => x.orbit!);
      expect(a!.period).toBeCloseTo(b!.period, 9);
      const separation = a!.a + b!.a;
      expect(separation).toBeGreaterThanOrEqual(80);
      expect(separation).toBeLessThanOrEqual(104);
      for (const o of planets) expect(o.a).toBeGreaterThanOrEqual(2.5 * separation - 1e-9);
    }
  });

  it('redDwarf: flares are announced, get more frequent with tier and never reach the outer lanes', () => {
    const flares = (tier: number) => {
      const s = make('redDwarf', 4, tier);
      const h = s.hazards[0]!;
      if (h.kind !== 'flare') throw new Error('expected flares');
      for (const e of h.events) {
        expect(e.warn).toBe(1.5);
        expect(e.range + e.thickness).toBeLessThan(s.entryLanes[2]!.offset);
      }
      h.events.slice(1).forEach((e, i) => {
        const gap = e.t0 - h.events[i]!.t0;
        expect(gap).toBeGreaterThanOrEqual(6);
        expect(gap).toBeLessThanOrEqual(10);
      });
      return h.events.length;
    };
    expect(flares(1)).toBeGreaterThan(flares(0));
  });

  it('brownDwarf and outpost have no hazards, and only brown dwarfs lack heat', () => {
    for (const s of [...all('brownDwarf'), ...all('outpost')]) expect(s.hazards).toEqual([]);
    for (const s of all('brownDwarf')) {
      expect(s.bodies.every((b) => b.heat === null)).toBe(true);
      expect(s.bodies.slice(1).every((b) => b.scoop?.resource === 'snacks')).toBe(true);
    }
  });
});
