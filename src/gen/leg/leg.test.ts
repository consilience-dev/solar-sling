import { describe, expect, it } from 'vitest';
import type { BalanceConfig } from '@/contracts/balance';
import type { CruisePickup, LegSpec } from '@/contracts/cruise';
import { cruise } from '@/sim';
import { hasClusters, hasGates, hazardRange } from './build';
import { layOut } from './generate';
import { generateLeg, legChecks } from './index';
import { balance, cases, clustersOf, gatesOn, mapOf, nameOf } from './testing';

describe('generateLeg', () => {
  it('covers at least 300 legs, every region and all tiers', () => {
    expect(cases.length).toBeGreaterThanOrEqual(300);
    expect(new Set(cases.map((c) => c.region)).size).toBe(8);
    expect(Math.min(...cases.map((c) => c.tier))).toBeLessThan(0.15);
    expect(Math.max(...cases.map((c) => c.tier))).toBeGreaterThan(0.95);
  });

  it('is pure and repeatable', () => {
    const map = mapOf(21);
    const before = JSON.stringify(map);
    const first = generateLeg(map, 5, { balance });
    expect(generateLeg(map, 5, { balance })).toEqual(first);
    expect(generateLeg(mapOf(21), 5, { balance, attempt: 0 })).toEqual(first);
    expect(generateLeg(map, 5, { balance, attempt: 1 })).not.toEqual(first);
    expect(generateLeg(mapOf(22), 5, { balance })).not.toEqual(first);
    expect(JSON.stringify(map)).toBe(before);
  });

  it('gives the same courses on every machine', () => {
    let h = 0;
    for (const { leg } of cases.slice(0, 40)) {
      for (const ch of JSON.stringify(leg)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    }
    expect(h >>> 0).toMatchInlineSnapshot(`2450790659`);
  });

  it('passes validateLeg and its own checks', () => {
    for (const c of cases) {
      expect(cruise.validateLeg(c.leg, balance, c.tier), nameOf(c)).toEqual([]);
      expect(legChecks(c.leg, balance), nameOf(c)).toEqual([]);
    }
  });

  it('leads to every onward system, at the far end of its route', () => {
    for (const { leg, edges, node, map } of cases) {
      expect(leg.fromNode).toBe(node);
      expect(leg.legLy).toBe(edges[0]!.legLy);
      expect(leg.tauStarYears).toBe(map.tauStarYears);
      expect(leg.destinations.map((d) => d.nodeId)).toEqual(edges.map((e) => e.to));
      const westToEast = [...leg.destinations].sort((a, b) => a.x - b.x);
      westToEast.forEach((d, i) => {
        const { bearing } = edges.find((e) => e.to === d.nodeId)!;
        const x = leg.length * Math.tan(bearing);
        expect(Math.abs(d.x - Math.max(-1500, Math.min(1500, x)))).toBeLessThan(1e-6);
        const planes = d.rings.filter((_, k) => k % 3 === 2).map((z) => z / leg.length);
        [0.72, 0.79, 0.86, 0.92, 0.97].forEach((f, k) => {
          expect(planes[k]).toBeCloseTo(f, 9);
        });
        const next = westToEast[i + 1];
        if (next && next.x !== d.x) expect(Math.sign(next.y)).toBe(-Math.sign(d.y));
      });
    }
  });

  it('puts one dodge gate on each true line above tier 0.5 and none below', () => {
    for (const c of cases) {
      const gates = c.leg.destinations.map((_, i) => gatesOn(c.leg, i).length);
      expect(new Set(gates), nameOf(c)).toEqual(new Set([hasGates(c.tier) ? 1 : 0]));
    }
  });

  it('has debris to smash from tier 0.3 up', () => {
    for (const c of cases) {
      if (!hasClusters(c.tier)) continue;
      const groups = clustersOf(c.leg);
      expect(groups.length, nameOf(c)).toBeGreaterThan(0);
      for (const g of groups) expect(g.length).toBeLessThanOrEqual(5);
    }
  });

  it('keeps the core dense and the last leg free of rogue bodies', () => {
    for (const { leg, region } of cases) {
      const rogues = leg.hazards.filter((h) => h.kind === 'rogue').length;
      const isCore = region === 'cmz' || region === 'nuclearCluster' || region === 'sgrA';
      expect(hazardRange(region)).toEqual(isCore ? [16, 24] : [6, 14]);
      if (isCore) expect(rogues).toBeLessThanOrEqual(1);
      if (region !== 'sgrA') continue;
      expect(rogues).toBe(0);
      expect(leg.destinations).toHaveLength(1);
    }
  });

  it('rarely retries and never needs the hand-laid course, which is valid too', () => {
    let retried = 0;
    for (const c of cases) {
      if (layOut(c.map, c.node, balance, 0, false) === null) retried += 1;
      const fixed = layOut(c.map, c.node, balance, 0, true);
      expect(fixed, nameOf(c)).not.toBeNull();
      expect(c.leg, nameOf(c)).not.toEqual(fixed);
    }
    expect(retried / cases.length).toBeLessThan(0.15);
  });

  it('keeps its layout rules when the balance item tunes the pads', () => {
    const tuned: BalanceConfig = {
      ...balance,
      cruise: { ...balance.cruise, padWispFuel: 3, padBloomFuel: 12 },
    };
    for (const { map, node, leg } of cases.slice(0, 40)) {
      const other = generateLeg(map, node, { balance: tuned });
      expect(legChecks(other, tuned)).toEqual([]);
      expect(other.pickups.length).toBe(leg.pickups.length);
    }
  });

  it('keeps a leg when a lifeline changes the systems it leads to', () => {
    // Legs are generated ahead of time in the background, before the lifeline rule has its say.
    for (const { map, node, leg } of cases.slice(0, 60)) {
      const changed = structuredClone(map);
      for (const system of changed.nodes) {
        if (system.archetype === 'sgrA') continue;
        Object.assign(system, { archetype: 'outpost', boostFactor: 2.9, lifeline: true });
        system.preview = { boost: 5, risk: 1, loot: ['snacks'] };
      }
      expect(generateLeg(changed, node, { balance })).toEqual(leg);
    }
  });

  it('rejects a system without onward routes', () => {
    const map = mapOf(1);
    expect(() => generateLeg(map, map.nodes.length - 1, { balance })).toThrow(/no onward route/);
    expect(() => generateLeg(map, 999, { balance })).toThrow(/no onward route/);
  });

  it('makes 100 legs quickly', () => {
    // The budget is 150 ms on a quiet machine. The limit leaves room for a busy CI runner.
    const limit = 450;
    const batch = cases.slice(0, 100);
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      const start = performance.now();
      for (const { map, node } of batch) generateLeg(map, node, { balance });
      best = Math.min(best, performance.now() - start);
    }
    console.log(`100 legs in ${best.toFixed(0)} ms`);
    expect(best).toBeLessThan(limit);
  });
});

describe('legChecks', () => {
  const { leg, tier } = cases.find((c) => c.region === 'bulge')!;
  const broken = (change: (copy: LegSpec) => void): string => {
    const copy = structuredClone(leg);
    change(copy);
    return legChecks(copy, balance).join('; ');
  };
  const fuel = leg.pickups.filter((p) => p.kind === 'fuel');

  it('reports each kind of problem', () => {
    expect(tier).toBeGreaterThan(0.5);
    const add = (copy: LegSpec, p: Partial<CruisePickup>) => {
      copy.pickups.push({ ...fuel[0]!, id: copy.pickups.length, ...p });
    };
    const { x, y } = leg.destinations[0]!;
    const rock = { kind: 'debris', radius: 20, damage: 1 } as const;
    expect(broken((c) => add(c, { amount: 7 }))).toMatch(/no wisp or bloom/);
    expect(broken((c) => add(c, { amount: 15 }))).toMatch(/fuel on offer/);
    expect(broken((c) => add(c, { x: x * 0.5, y: 0, z: 3000 }))).toMatch(/never steers/);
    expect(broken((c) => add(c, { ...c.hazards[0], kind: 'scrap' }))).toMatch(/against a rock/);
    expect(broken((c) => c.hazards.splice(0))).toMatch(/0 hazards; no|no guarded bloom; 0 hazards/);
    expect(broken((c) => c.hazards.push({ ...c.hazards[0]! }))).toMatch(/overlap/);
    expect(broken((c) => c.hazards.push({ ...rock, x, y, z: 5900 }))).toMatch(/arrival/);
    expect(
      broken((c) => {
        const [rx, ry, z] = c.destinations[0]!.rings as [number, number, number];
        c.hazards.push({ ...rock, x: rx, y: ry, z });
      }),
    ).toMatch(/inside ring 0/);
    expect(
      broken((c) => {
        c.backdrop.nebulae[0]!.x = 0;
        c.backdrop.nebulae[0]!.y = 0;
      }),
    ).toMatch(/nebula 0/);
    expect(
      broken((c) => {
        for (const h of c.hazards) if (h.kind === 'rogue') h.flybyDw = 0.2;
      }),
    ).toMatch(/flybys add/);
  });
});
