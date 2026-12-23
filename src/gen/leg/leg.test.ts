import { describe, expect, it } from 'vitest';
import type { BalanceConfig } from '@/contracts/balance';
import type { CruisePickup, LegSpec } from '@/contracts/cruise';
import { skyPlaceFor } from '../systems/sky';
import { CROSSING, FIELD } from './build';
import { isDrifting, meetTime, pacedSpeedAt, positionAt, speedAt } from './drift';
import { layOut, problemsOf } from './generate';
import { generateLeg, legChecks } from './index';
import { distance, distanceToSegment, mix, offset } from './lines';
import { balance, cases, mapOf, nameOf, quantiles } from './testing';

const spreadOf = (values: number[]): number => Math.max(...values) - Math.min(...values);
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

/** A leg without its skies: systems/sky.test.ts watches those, and they never move a course. */
const courseOf = (leg: LegSpec): string =>
  JSON.stringify(leg, (key, value) => (key === 'place' || key === 'placeFrom' ? undefined : value));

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
      for (const ch of courseOf(leg)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    }
    expect(h >>> 0).toMatchInlineSnapshot(`1114645151`);
  });

  it('shows each system under the sky of its own stage, both ways', () => {
    for (const { leg, map, node } of cases) {
      expect(leg.backdrop.placeFrom).toEqual(skyPlaceFor(map.nodes[node]!));
      for (const d of leg.destinations) expect(d.place).toEqual(skyPlaceFor(map.nodes[d.nodeId]!));
    }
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
      expect(kinds.size, nameOf(c)).toBeGreaterThanOrEqual(2);
    }
  });

  it('offers places away from every direct route on most legs', () => {
    const withDetour = cases.filter((c) => {
      const from = { x: 0, y: 0, z: 0 };
      const ends = c.leg.destinations.map(({ x, y }) => ({ x, y, z: c.leg.length }));
      return c.leg.landmarks!.some((l) =>
        ends.every((end) => distanceToSegment(from, end, l) > l.radius),
      );
    });
    expect(withDetour.length / cases.length).toBeGreaterThan(0.8);
  });

  it('gets denser, faster and tighter toward the core', () => {
    const third = (from: number, to: number) => cases.filter((c) => c.tier >= from && c.tier < to);
    const measure = (group: typeof cases) => {
      const drifting = group.map((c) => c.leg.hazards.filter(isDrifting));
      const speeds = drifting.flat().map((h) => distance(positionAt(h, 1), h));
      return {
        density: median(group.map((c) => (c.leg.hazards.length * 1000) / c.leg.length)),
        moving: median(group.map((c, i) => drifting[i]!.length / c.leg.hazards.length)),
        speed: median(speeds),
        gap: median(group.flatMap((c) => c.leg.landmarks!.map((l) => l.gap.radius))),
        length: median(group.map((c) => c.leg.length)),
      };
    };
    const [calm, wild] = [measure(third(0, 0.3)), measure(third(0.7, 1.1))];
    console.log({ calm, wild });
    expect(wild.density / calm.density).toBeGreaterThan(1.3);
    expect(wild.moving).toBeGreaterThan(calm.moving + 0.08);
    expect(wild.speed / calm.speed).toBeGreaterThan(1.3);
    expect(wild.gap).toBeLessThan(calm.gap);
    expect(wild.length / calm.length).toBeGreaterThan(1.3);
  });

  it('fills every asteroid field with rocks, on calm legs too', () => {
    const counts = cases.flatMap(({ leg, w }) =>
      leg
        .landmarks!.filter((l) => l.kind === 'asteroids')
        .map((l) => {
          const rocks = leg.hazards.filter((h) => h.kind === 'debris');
          return rocks.filter((h) => {
            const p = positionAt(h, meetTime(h.z, w, balance));
            const isBeside = Math.hypot(p.x - l.x, p.y - l.y) < l.radius;
            return isBeside && p.z > l.gap.az && p.z < l.gap.bz;
          }).length;
        }),
    );
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(5);
  });

  it('has one whole snack pod on about half of the legs', () => {
    const pods = cases.map(({ leg }) => leg.pickups.filter((p) => p.kind === 'snacks'));
    expect(new Set(pods.flat().map((p) => p.amount))).toEqual(new Set([1]));
    expect(Math.max(...pods.map((found) => found.length))).toBe(1);
    const share = pods.flat().length / cases.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
  });

  it('has two rocks cross every gap while a par ship is in it, and never shuts one', () => {
    // Worked out here step by step, apart from the closed form that the generator uses.
    const { dodgeDistance } = balance.cruise;
    for (const { leg, w, ...c } of cases.filter((_, i) => i % 4 === 0)) {
      const name = `seed ${c.map.seed} node ${c.node}`;
      for (const { gap } of leg.landmarks!) {
        const a = { x: gap.ax, y: gap.ay, z: gap.az };
        const b = { x: gap.bx, y: gap.by, z: gap.bz };
        const start = distance({ x: 0, y: 0, z: 0 }, a);
        const across = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4);
        for (const pace of [0.5, 0.75, 1, 1.25, 1.5]) {
          const speed = speedAt(w * pace, balance);
          const crossers = new Set<number>();
          for (let f = 0; f <= 1; f += 0.02) {
            const t = (start + f * distance(a, b)) / speed;
            const ship = mix(a, b, f);
            const near = leg.hazards.flatMap((h, i) => {
              const p = positionAt(h, t);
              if (Math.abs(p.z - ship.z) > h.radius) return [];
              const room = distanceToSegment(a, b, p) - h.radius;
              if (room >= gap.radius - 1e-6) return [];
              // Only drifting rocks small enough for one dodge may be in here.
              expect(h.kind === 'debris' && isDrifting(h), name).toBe(true);
              expect(h.radius, name).toBeLessThan(dodgeDistance / 2 + 2);
              crossers.add(i);
              return [{ ...p, radius: h.radius }];
            });
            // There is always room beside them, wide enough for the ship many times over.
            const ways = across.map((angle) => offset(ship, gap.radius * 0.7, angle));
            const room = (p: typeof ship) =>
              Math.min(...near.map((h) => distance(h, p) - h.radius));
            expect(Math.max(...[ship, ...ways].map(room)), name).toBeGreaterThan(15);
          }
          if (pace === 1) expect(crossers.size, name).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('never puts the second gap of a route in line with the first', () => {
    const { dodgeDistance } = balance.cruise;
    for (const { leg, w, ...c } of cases) {
      for (const d of leg.destinations) {
        const crossed = leg
          .landmarks!.filter((l) => {
            const f = l.z / leg.length;
            return Math.hypot(l.x - d.x * f, l.y - d.y * f) < l.radius * CROSSING;
          })
          .sort((p, q) => p.z - q.z);
        const gaps = crossed.map(({ gap: g }) => {
          const f = (g.az + g.bz) / 2 / leg.length;
          return { x: (g.ax + g.bx) / 2 - d.x * f, y: (g.ay + g.by) / 2 - d.y * f, ...g };
        });
        const isTurn = gaps.some((p, i) =>
          gaps.slice(i + 1).some((q) => {
            const steps = Math.hypot(q.x - p.x, q.y - p.y) / dodgeDistance;
            const seconds = (q.az - p.bz) / pacedSpeedAt(w, balance);
            return steps >= 2 && steps <= 4 && seconds >= 2.5 && seconds <= 4;
          }),
        );
        expect(isTurn, `seed ${c.map.seed} node ${c.node} to ${d.nodeId}`).toBe(true);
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
        expect(Math.min(...lanes), `seed ${c.map.seed} node ${c.node}`).toBeGreaterThan(0);
        const nearest = Math.min(...lanes);
        expect(nearest, `seed ${c.map.seed} node ${c.node}`).toBeLessThan(131);
      }
    }
  });

  it('rarely retries, and a sparser course is always there to fall back on', () => {
    let retried = 0;
    for (const c of cases) {
      if (layOut(c.map, c.node, balance, 0, false) === null) retried += 1;
      expect(layOut(c.map, c.node, balance, 0, true), nameOf(c)).not.toBeNull();
    }
    expect(retried / cases.length).toBeLessThan(0.05);
  });

  it('keeps its rules when the numbers are tuned', () => {
    const { cruise } = balance;
    const pads = { ...cruise, padWispFuel: 3, padBloomFuel: 12 };
    for (const tuned of [
      { ...balance, cruise: pads },
      { ...balance, cruise: { ...cruise, lateralSpreadCu: 2000, ringCount: 5 } },
      { ...balance, run: { ...balance.run, paceCruise: 1.4 } },
    ] as BalanceConfig[]) {
      for (const { map, node, tier, w } of cases.slice(0, 80)) {
        const leg = generateLeg(map, node, { balance: tuned });
        expect(problemsOf(leg, tuned, tier, w), `node ${node}`).toEqual([]);
      }
    }
  });

  it('keeps a course when a lifeline changes the systems it leads to', () => {
    // Legs are generated ahead of time in the background, before the lifeline rule has its say.
    for (const { map, node, leg } of cases.slice(0, 60)) {
      const changed = structuredClone(map);
      for (const system of changed.nodes) {
        if (system.archetype === 'sgrA') continue;
        Object.assign(system, { archetype: 'outpost', boostFactor: 2.9, lifeline: true });
        system.preview = { boost: 5, risk: 1, loot: ['snacks'] };
      }
      expect(courseOf(generateLeg(changed, node, { balance }))).toBe(courseOf(leg));
    }
  });

  it('rejects a system without onward routes', () => {
    const map = mapOf(1);
    expect(() => generateLeg(map, map.nodes.length - 1, { balance })).toThrow(/no onward route/);
    expect(() => generateLeg(map, 999, { balance })).toThrow(/no onward route/);
  });
});

describe('legChecks', () => {
  const { leg, w } = cases.find(
    (c) => c.region === 'bulge' && c.leg.hazards.some((h) => h.kind === 'rogue'),
  )!;
  const broken = (change: (copy: LegSpec) => void): string => {
    const copy = structuredClone(leg);
    change(copy);
    return legChecks(copy, balance, w).join('; ');
  };
  const fuel = leg.pickups.find((p) => p.kind === 'fuel')!;
  const add = (copy: LegSpec, p: Partial<CruisePickup>) => {
    copy.pickups.push({ ...fuel, id: copy.pickups.length, ...p });
  };
  const rock = { kind: 'debris', radius: 20, damage: 1 } as const;

  it('accepts the unbroken leg', () => expect(broken(() => {})).toBe(''));

  it.each<[string, RegExp, (c: LegSpec) => void]>([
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
      'a rock too big to dodge that drifts into a gap',
      /closes gap 0/,
      (c) => {
        const { ax, ay, az, bx, by, bz, radius } = c.landmarks![0]!.gap;
        const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
        // Starts well above the gap and falls into it about when ships come by.
        const t = z / 150;
        c.hazards.push({
          ...rock,
          radius: 60,
          x,
          y: (ay + by) / 2 + radius + 400,
          z,
          vy: -(radius + 400) / t,
        });
      },
    ],
    [
      'a gap that nothing crosses',
      /0 rocks cross gap 0/,
      (c) => {
        c.hazards = c.hazards.filter((h) => !isDrifting(h));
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
        c.hazards.push({ ...rock, x, y, z: c.length - 60 });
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
      'a flight that takes too long',
      /takes 3\d/,
      (c) => {
        c.length *= 1.4;
      },
    ],
    [
      'a route that misses its places',
      /crosses 0 places/,
      (c) => {
        for (const l of c.landmarks!) l.y += 2000;
      },
    ],
    [
      'a dull stretch',
      /is quiet from/,
      (c) => {
        c.pickups = [];
        c.hazards = [];
      },
    ],
    [
      'too few flybys',
      /0 flybys/,
      (c) => {
        c.hazards = c.hazards.filter((h) => h.kind !== 'rogue');
      },
    ],
    ['two prizes', /2 exotic/, (c) => add(c, { kind: 'exotic', amount: 1 })],
    [
      'a prize without guards',
      /not guarded/,
      (c) => {
        c.hazards = c.hazards.filter((h) => !isDrifting(h));
      },
    ],
    [
      'a prize in a gap',
      /lies in a gap/,
      (c) => {
        const { ax, ay, az } = c.landmarks![0]!.gap;
        Object.assign(c.pickups.find((p) => p.kind === 'exotic')!, { x: ax, y: ay, z: az });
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
