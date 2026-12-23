import { describe, expect, it } from 'vitest';
import { type BalanceConfig, DEFAULT_BALANCE } from '@/contracts/balance';
import type { CruisePickup } from '@/contracts/cruise';
import { FIELD, movesFrom } from './build';
import type { CourseLeg } from './contract';
import { isDrifting } from './drift';
import { layOut, problemsOf } from './generate';
import { generateLeg, legChecks } from './index';
import { distanceToSegment } from './lines';
import { balance, cases, mapOf, nameOf, quantiles } from './testing';

const spreadOf = (values: number[]): number => Math.max(...values) - Math.min(...values);
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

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
    expect(h >>> 0).toMatchInlineSnapshot(`2266924832`);
  });

  it('passes every rule', () => {
    for (const c of cases) expect(problemsOf(c.leg, balance, c.tier, c.w), nameOf(c)).toEqual([]);
  });

  it('leads to every onward system, on the side its exit bearing points to', () => {
    for (const { leg, edges, node, map } of cases) {
      expect(leg.fromNode).toBe(node);
      expect(leg.legLy).toBe(edges[0]!.legLy);
      expect(leg.tauStarYears).toBe(map.tauStarYears);
      expect(leg.destinations.map((d) => d.nodeId)).toEqual(edges.map((e) => e.to));
      const byX = [...leg.destinations].sort((a, b) => a.x - b.x).map((d) => d.nodeId);
      const byBearing = [...edges].sort((a, b) => a.bearing - b.bearing).map((e) => e.to);
      expect(byX).toEqual(byBearing);
      for (const d of leg.destinations) {
        const { bearing } = edges.find((e) => e.to === d.nodeId)!;
        expect(Math.sign(d.x)).toBe(Math.sign(bearing));
        expect(Math.abs(d.x)).toBeGreaterThanOrEqual(
          leg.length * Math.tan(Math.abs(bearing)) - 1e-6,
        );
        expect(d.rings).toHaveLength(9);
      }
      expect(leg.lastRingRadius).toBeLessThan(leg.ringRadius);
    }
  });

  it('spreads its places over the width and height instead of along a tube', () => {
    const wide = cases.map((c) => spreadOf(c.leg.landmarks!.map((l) => l.x)));
    const high = cases.map((c) => spreadOf(c.leg.landmarks!.map((l) => l.y)));
    console.log(`places apart in x: ${quantiles(wide)}\nplaces apart in y: ${quantiles(high)}`);
    expect(median(wide)).toBeGreaterThan(1000);
    expect(median(high)).toBeGreaterThan(500);
    for (const c of cases) {
      const kinds = new Set(c.leg.landmarks!.map((l) => l.kind));
      expect(kinds.size, nameOf(c)).toBeGreaterThanOrEqual(3);
    }
  });

  it('leads every direct route through or beside a place, and has a detour on every leg', () => {
    for (const c of cases) {
      const from = { x: 0, y: 0, z: 0 };
      const routes = c.leg.destinations.map(({ x, y }) => ({ x, y, z: c.leg.length }));
      const reaches = (l: { x: number; y: number; z: number; radius: number }) =>
        routes.map((end) => distanceToSegment(from, end, l) < l.radius);
      const table = c.leg.landmarks!.map(reaches);
      routes.forEach((_, i) => {
        expect(
          table.some((row) => row[i]),
          nameOf(c),
        ).toBe(true);
      });
      expect(
        table.some((row) => !row.includes(true)),
        nameOf(c),
      ).toBe(true);
    }
  });

  it('sets about a third of the hazards adrift from tier 0.3 up, and none below', () => {
    for (const c of cases) {
      const share = c.leg.hazards.filter(isDrifting).length / c.leg.hazards.length;
      if (c.tier < movesFrom) {
        expect(share, nameOf(c)).toBe(0);
      } else {
        expect(share, nameOf(c)).toBeGreaterThan(0.25);
        expect(share, nameOf(c)).toBeLessThan(0.42);
      }
    }
  });

  it('keeps every prize inside a place and out of its safe lane', () => {
    for (const { leg, ...c } of cases) {
      const prizes = leg.pickups.filter((p) => p.amount !== balance.cruise.padWispFuel);
      expect(prizes.length).toBeGreaterThanOrEqual(3);
      for (const p of prizes) {
        expect(p.z / leg.length).toBeGreaterThan(FIELD[0] - 0.02);
        expect(p.z / leg.length).toBeLessThan(FIELD[1] + 0.02);
        const lanes = leg.landmarks!.map(({ gap: g }) => {
          const a = { x: g.ax, y: g.ay, z: g.az };
          return distanceToSegment(a, { x: g.bx, y: g.by, z: g.bz }, p) - g.radius;
        });
        const nearest = Math.min(...lanes.map(Math.abs));
        expect(nearest, `seed ${c.map.seed} node ${c.node}`).toBeLessThan(121);
      }
    }
  });

  it('keeps the last leg free of rogue bodies', () => {
    for (const { leg } of cases.filter((c) => c.region === 'sgrA')) {
      expect(leg.hazards.some((h) => h.kind === 'rogue')).toBe(false);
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
    expect(retried / cases.length).toBeLessThan(0.05);
  });

  it('keeps its rules when the numbers are tuned', () => {
    const { cruise } = balance;
    const pads = { ...cruise, padWispFuel: 3, padBloomFuel: 12 };
    for (const tuned of [{ ...balance, cruise: pads }, DEFAULT_BALANCE] as BalanceConfig[]) {
      for (const { map, node, tier, w } of cases.slice(0, 80)) {
        const leg = generateLeg(map, node, { balance: tuned });
        expect(problemsOf(leg, tuned, tier, w), `node ${node}`).toEqual([]);
      }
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
  const { leg, w } = cases.find(
    (c) => c.region === 'bulge' && c.leg.hazards.some((h) => h.kind === 'rogue'),
  )!;
  const broken = (change: (copy: CourseLeg) => void): string => {
    const copy = structuredClone(leg);
    change(copy);
    return legChecks(copy, balance, w).join('; ');
  };
  const fuel = leg.pickups.find((p) => p.kind === 'fuel')!;
  const add = (copy: CourseLeg, p: Partial<CruisePickup>) => {
    copy.pickups.push({ ...fuel, id: copy.pickups.length, ...p });
  };
  const rock = { kind: 'debris', radius: 20, damage: 1 } as const;

  it('accepts the unbroken leg', () => expect(broken(() => {})).toBe(''));

  it.each<[string, RegExp, (c: CourseLeg) => void]>([
    ['odd fuel', /no wisp or bloom/, (c) => add(c, { amount: 7 })],
    [
      'too much fuel',
      /fuel on offer/,
      (c) => {
        for (let i = 0; i < 9; i++) add(c, { amount: 15 });
      },
    ],
    [
      'no landmarks',
      /0 landmarks/,
      (c) => {
        c.landmarks = [];
      },
    ],
    [
      'a narrow gap',
      /gap 0 is too narrow/,
      (c) => {
        c.landmarks![0]!.gap.radius = 60;
      },
    ],
    [
      'an unmarked gap',
      /gap 0 is not marked/,
      (c) => {
        c.landmarks![0]!.gap.ay += 900;
        c.landmarks![0]!.gap.by += 900;
      },
    ],
    [
      'a blocked gap',
      /closes gap 0/,
      (c) => {
        const { ax, ay, az, bx, by, bz } = c.landmarks![0]!.gap;
        c.hazards.push({ ...rock, x: (ax + bx) / 2, y: (ay + by) / 2, z: (az + bz) / 2 });
      },
    ],
    [
      'a rock that drifts into a gap',
      /closes gap 0/,
      (c) => {
        const { ax, ay, az, bx, by, bz, radius } = c.landmarks![0]!.gap;
        const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
        // Starts well above the gap and falls into it about when ships come by.
        const t = z / 150;
        c.hazards.push({ ...rock, x, y: (ay + by) / 2 + radius + 400, z, vy: -(radius + 400) / t });
      },
    ],
    [
      'a pickup in a rock',
      /against a rock/,
      (c) => {
        const h = c.hazards.find((o) => o.kind === 'debris' && !isDrifting(o))!;
        add(c, { kind: 'scrap', x: h.x, y: h.y, z: h.z });
      },
    ],
    [
      'too few hazards',
      /0 hazards/,
      (c) => {
        c.hazards = [];
      },
    ],
    [
      'a rich flyby',
      /flyby gain 0.2/,
      (c) => {
        for (const h of c.hazards) if (h.kind === 'rogue') h.flybyDw = 0.2;
      },
    ],
    [
      'a rock at the arrival',
      /arrival/,
      (c) => {
        const { x, y } = c.destinations[0]!;
        c.hazards.push({ ...rock, x, y, z: 5900 });
      },
    ],
    [
      'a rock in a ring',
      /inside ring 0/,
      (c) => {
        const [x, y, z] = c.destinations[0]!.rings as [number, number, number];
        c.hazards.push({ ...rock, x, y, z });
      },
    ],
    [
      'no nebulae',
      /0 nebulae/,
      (c) => {
        c.backdrop.nebulae = [];
      },
    ],
  ])('reports %s', (_, message, change) => {
    expect(broken(change)).toMatch(message);
  });
});
