import { describe, expect, it, vi } from 'vitest';
import type { LegSpec, MapEdge } from '@/contracts';
import { makeRng } from '@/core/prng';
import { generateMap } from '@/gen/galaxy';
import { runConfig } from '@/gen/galaxy/fixtures';
import * as cruise from '@/sim/cruise';
import { TRANSIT_FIXTURES, transitSim } from '@/sim/transit';
import { BALANCE } from '@/sim/transit/test-kit';
import { chooseTarget, cruisePlayer, noisyPlayer, type PlayerProfile, PROFILES } from './policies';
import { flyPolicy, SystemSolver } from './solver';

/** Searches take seconds, more on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const STATS = BALANCE.ship;

describe('noisyPlayer', () => {
  const { spec } = TRANSIT_FIXTURES.fxSunlike;
  const solver = new SystemSolver(spec, STATS, BALANCE);

  function play(profile: PlayerProfile, seed: number) {
    const s = transitSim.create(spec, { lane: 0, w: 0.3 }, STATS, BALANCE.run.start, BALANCE);
    flyPolicy(s, noisyPlayer(profile, makeRng(seed), { solver }));
    return s;
  }
  const seeds = Array.from({ length: 16 }, (_, i) => i);
  const meanGain = (profile: PlayerProfile) =>
    seeds.reduce((sum, seed) => sum + play(profile, seed).w - 0.3, 0) / seeds.length;

  it('plays the same stage the same way for the same seed', () => {
    const hashes = [play(PROFILES.average, 4), play(PROFILES.average, 4)].map(transitSim.hash);
    expect(hashes[0]).toBe(hashes[1]);
    expect(transitSim.hash(play(PROFILES.average, 5))).not.toBe(hashes[0]);
  });

  it('finishes every stage it starts', () => {
    for (const { spec: other } of Object.values(TRANSIT_FIXTURES)) {
      const s = transitSim.create(other, { lane: 1, w: 0.5 }, STATS, BALANCE.run.start, BALANCE);
      flyPolicy(s, noisyPlayer(PROFILES.average, makeRng(1)));
      expect(s.outcome, other.name).not.toBeNull();
    }
  });

  it('gains more the better the player is', () => {
    const [ace, good, novice] = [PROFILES.ace, PROFILES.good, PROFILES.novice].map(meanGain);
    expect(ace).toBeGreaterThan(good!);
    expect(good).toBeGreaterThan(novice!);
    expect(ace).toBeGreaterThan(1);
  });
});

describe('cruisePlayer', () => {
  function fly(leg: LegSpec, goal: number, w: number, cruiseSkill: number, seed: number) {
    const targetNode = leg.destinations[goal]!.nodeId;
    const res = { ...BALANCE.run.start, hull: 9 };
    const s = cruise.create(leg, { bearing: 0, w, targetNode }, STATS, res, BALANCE);
    const policy = cruisePlayer({ ...PROFILES.good, cruiseSkill }, makeRng(seed));
    const input = { yaw: 0, pitch: 0, boost: false };
    policy.reset(s);
    while (s.outcome === null) {
      policy.act(s, input);
      cruise.step(s, input);
    }
    return s;
  }

  /** Share of the target's rings that are flown through. */
  function rings(cruiseSkill: number): number {
    let passed = 0;
    let all = 0;
    for (let seed = 0; seed < 24; seed++) {
      const leg = cruise.fxFork;
      const goal = seed % leg.destinations.length;
      const s = fly(leg, goal, 0.6, cruiseSkill, seed);
      const counts = leg.destinations.map((d) => d.rings.length / 3);
      const first = counts.slice(0, goal).reduce((a, b) => a + b, 0);
      const states = [...s.ringState.slice(first, first + counts[goal]!)];
      passed += states.filter((r) => r === cruise.RingState.Passed).length;
      all += states.length;
    }
    return passed / all;
  }

  it('flies through more rings with more skill', () => {
    const [clumsy, fair, perfect] = [0, 0.6, 1].map(rings);
    expect(perfect).toBeGreaterThan(0.95);
    expect(fair).toBeLessThan(perfect!);
    expect(clumsy).toBeLessThan(fair!);
  });

  it('is hit more often the later it reacts, and never when it is flawless', () => {
    const hits = (skill: number) =>
      Array.from({ length: 24 }, (_, i) => fly(cruise.fxHazards, 0, 1.2, skill, i).damageTaken);
    const [clumsy, fair, perfect] = [0, 0.7, 1].map((k) => hits(k).reduce((a, b) => a + b, 0));
    expect(perfect).toBe(0);
    expect(fair).toBeGreaterThan(0);
    expect(clumsy).toBeGreaterThan(fair!);
  });
});

describe('chooseTarget', () => {
  const galaxy = generateMap(runConfig(1), BALANCE);
  const edges: MapEdge[] = galaxy.layers[1]!.map((to, i) => ({
    from: 0,
    to,
    bearing: 0.3 * i,
    legLy: 100,
  }));
  const map = (previews: { boostFactor: number; risk: number }[]) => ({
    ...galaxy,
    nodes: galaxy.nodes.map((n) => {
      const p = previews[edges.findIndex((e) => e.to === n.id)];
      return p === undefined
        ? n
        : { ...n, boostFactor: p.boostFactor, preview: { ...n.preview, risk: p.risk, loot: [] } };
    }),
  });

  it('goes for speed when greedy and for safety when careful', () => {
    const m = map([
      { boostFactor: 1, risk: 1 },
      { boostFactor: 2, risk: 5 },
    ]);
    expect(chooseTarget(m, edges.slice(0, 2), 0.15, { ...PROFILES.ace, greed: 1 })).toBe(
      edges[1]!.to,
    );
    expect(chooseTarget(m, edges.slice(0, 2), 0.15, { ...PROFILES.ace, greed: 0 })).toBe(
      edges[0]!.to,
    );
  });

  it('prefers what lies ahead when all else is equal, and says so when nothing is left', () => {
    const m = map([
      { boostFactor: 1, risk: 2 },
      { boostFactor: 1, risk: 2 },
    ]);
    expect(chooseTarget(m, edges.slice(0, 2), 0, PROFILES.good)).toBe(edges[0]!.to);
    expect(chooseTarget(m, edges.slice(0, 2), 0.3, PROFILES.good)).toBe(edges[1]!.to);
    expect(chooseTarget(m, [], 0, PROFILES.good)).toBe(-1);
  });
});
