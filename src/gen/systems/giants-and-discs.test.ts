/** What makes each of redGiant, blueGiant, whiteDwarf, protoDisk and triple itself. General validity is in systems.test.ts. */
import { describe, expect, it } from 'vitest';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import type { BodySpec, FieldSpec, HazardSpec, PickupSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atanh, cos, hypot, PI, sin, sinh, TAU, tanh } from '@/core';
import { transitSim } from '@/sim/transit';
import { closestApproach } from './checks';
import { ARCHETYPES, generateSystem } from './index';
import { gainTarget, parEntryW } from './kit';
import { orbitBeta, radialExtent } from './rails';
import { SAMPLE_CONTEXT, sampleNode, sampleParams } from './testing';

const still = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
const TIERS = [0, 0.35, 0.7, 1];
interface Sample {
  spec: SystemSpec;
  tier: number;
  seed: number;
}
const many = (id: ArchetypeId, count = 120): Sample[] =>
  Array.from({ length: count }, (_, seed) => {
    const tier = TIERS[seed % TIERS.length]!;
    return { seed, tier, spec: generateSystem(sampleNode(id, seed, tier), SAMPLE_CONTEXT) };
  });
const field = <K extends FieldSpec['kind']>(s: SystemSpec, kind: K) =>
  s.fields.filter((f): f is Extract<FieldSpec, { kind: K }> => f.kind === kind);
const hazard = <K extends HazardSpec['kind']>(s: SystemSpec, kind: K) =>
  s.hazards.filter((h): h is Extract<HazardSpec, { kind: K }> => h.kind === kind);
/** Pickups grouped into the circles they lie on, around one body. */
function circles(s: SystemSpec, body: BodySpec, kind: ResourceKind) {
  const found = new Map<number, PickupSpec[]>();
  for (const k of s.pickups) {
    if (k.body === body.id && k.kind === kind) found.set(k.r, [...(found.get(k.r) ?? []), k]);
  }
  return [...found.values()].sort((a, b) => a[0]!.r - b[0]!.r);
}
const worth = (list: PickupSpec[]) => list.reduce((sum, k) => sum + k.amount, 0);
/** The arc ends in a snack pod, and sweeping all of it at par speed heats a ship up but does not burn it. */
function expectDare(s: SystemSpec, star: BodySpec, arc: PickupSpec[], tier: number, note: string) {
  const { r, angle0 } = arc[0]!;
  const pod = s.pickups.find((k) => k.kind === 'snacks' && k.body === star.id)!;
  expect(pod.r, note).toBe(r);
  const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('redGiant', 0, tier))));
  const { radius, rate } = star.heat!;
  const perSecond = (rate * (radius - r)) / (radius - star.radius);
  const cooked = (perSecond * r * Math.abs(pod.angle0 - angle0)) / speed;
  expect(cooked, note).toBeGreaterThan(0.25);
  expect(cooked, note).toBeLessThan(0.9);
}
const planets = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'planet');
const share = (list: Sample[], of: (s: Sample) => boolean) => list.filter(of).length / list.length;

/** Rapidity lost by a ship at par that flies `length` su against a push or through drag. */
function flightCost(tier: number, length: number, slowing: (x: number, p: number) => number) {
  const w0 = parEntryW(sampleParams(sampleNode('redGiant', 0, tier)));
  let p = sinh(w0);
  const steps = 2000;
  for (let i = 0; i < steps; i++) {
    const beta = p / Math.sqrt(1 + p * p);
    p -= (slowing(((i + 0.5) * length) / steps, p) * length) / steps / (C_SU * beta);
  }
  return w0 - atanh(p / Math.sqrt(1 + p * p));
}

describe('redGiant', () => {
  const list = many('redGiant');
  const star = (s: SystemSpec) => s.bodies[0]!;

  it('has a giant in the middle with planets well clear of it, even at its largest', () => {
    for (const { spec, seed } of list) {
      const { radius, pulsation, anchor, visual } = star(spec);
      expect(radius).toBeGreaterThanOrEqual(70);
      expect(radius).toBeLessThanOrEqual(180);
      expect(visual).toMatchObject({ lumClass: expect.stringMatching(/giant$/) });
      const swollen = radius * (1 + (pulsation?.amplitude ?? 0));
      expect(anchor!.ringRadius).toBeGreaterThan(swollen);
      for (const b of planets(spec)) {
        expect(b.orbit!.a, `seed ${seed}`).toBeGreaterThanOrEqual(2.2 * radius);
        expect(b.orbit!.a - b.anchor!.ringRadius, `seed ${seed}`).toBeGreaterThan(swollen);
      }
    }
  });

  it('pulses in about 4 of 10 systems, and always at high tier', () => {
    const pulses = ({ spec }: Sample) => star(spec).pulsation !== null;
    expect(
      share(
        list.filter((s) => s.tier > 0.6),
        pulses,
      ),
    ).toBe(1);
    const calm = share(
      list.filter((s) => s.tier <= 0.6),
      pulses,
    );
    expect(calm).toBeGreaterThan(0.25);
    expect(calm).toBeLessThan(0.55);
  });

  it('offers fuel inside the heat, within reach of a swing', () => {
    for (const { spec } of list) {
      const { scoop, heat, anchor, pulsation, radius } = star(spec);
      expect(scoop!.resource).toBe('fuel');
      expect(scoop!.outer).toBeLessThan(heat!.radius);
      expect(scoop!.inner).toBeLessThan(anchor!.ringRadius);
      expect(scoop!.inner).toBeGreaterThan(radius * (1 + (pulsation?.amplitude ?? 0)));
    }
  });

  it('has two arcs of fuel in the hot gas, and a ship at par can sweep the rich one alive', () => {
    for (const { spec, tier, seed } of list) {
      const giant = star(spec);
      const { anchor } = giant;
      const arcs = circles(spec, giant, 'fuel');
      expect(arcs).toHaveLength(2);
      const [inner, outer] = arcs as [PickupSpec[], PickupSpec[]];
      expect(outer[0]!.r).toBeLessThan(anchor!.ringRadius);
      expect(outer[0]!.r - inner[0]!.r).toBeGreaterThanOrEqual(5);
      expect(worth(inner)).toBeGreaterThan(worth(outer));
      expectDare(spec, giant, inner, tier, `seed ${seed}`);
    }
  });

  it('has a wind that costs 0.03 to 0.06 to cross at par speed', () => {
    for (const { spec, tier } of list.slice(0, 24)) {
      const [wind] = field(spec, 'wind');
      const r = star(spec).radius;
      expect(wind!.radius).toBeCloseTo(3 * r, 9);
      const push = (x: number) => wind!.strength * (x / wind!.radius);
      const cost = flightCost(tier, wind!.radius - r, push);
      expect(cost).toBeGreaterThan(0.028);
      expect(cost).toBeLessThan(0.065);
    }
  });
});

describe('blueGiant', () => {
  const list = many('blueGiant');
  const stars = (s: SystemSpec) => s.bodies.filter((b) => b.kind === 'star');

  it('is a pair in about 3 of 10 systems, and the pair carries speed', () => {
    const pairs = list.filter(({ spec }) => stars(spec).length === 2);
    expect(pairs.length / list.length).toBeGreaterThan(0.15);
    expect(pairs.length / list.length).toBeLessThan(0.45);
    for (const { spec } of pairs) {
      const [a, b] = stars(spec) as [BodySpec, BodySpec];
      expect(a.orbit!.period).toBe(b.orbit!.period);
      const apart = a.orbit!.a + b.orbit!.a;
      expect(apart).toBeGreaterThanOrEqual(180);
      expect(apart).toBeLessThanOrEqual(240);
      const slowest = Math.min(orbitBeta(a.orbit!), orbitBeta(b.orbit!));
      expect(slowest).toBeGreaterThan(orbitBeta(planets(spec).at(-1)!.orbit!));
    }
  });

  it('recharges boost only in the heat, and a swing can reach that light', () => {
    for (const { spec } of list) {
      for (const s of stars(spec)) {
        expect(s.scoop).toMatchObject({ resource: 'boost', rate: 0.12 });
        expect(s.scoop!.outer).toBeLessThan(s.heat!.radius);
        expect(s.scoop!.inner).toBeLessThan(s.anchor!.ringRadius);
      }
    }
  });

  it('has arcs of fuel in the light of one star that a ship at par can sweep alive', () => {
    for (const { spec, seed, tier } of list) {
      const lit = stars(spec).filter((s) => circles(spec, s, 'fuel').length > 0);
      expect(lit, `seed ${seed}`).toHaveLength(1);
      const [inner] = circles(spec, lit[0]!, 'fuel');
      expectDare(spec, lit[0]!, inner!, tier, `seed ${seed}`);
    }
  });

  it('keeps planets and rubble out of the heat, and exotic matter in the wind', () => {
    for (const { spec, seed } of list) {
      const hot = Math.max(...stars(spec).map((s) => (s.orbit?.a ?? 0) + s.heat!.radius));
      for (const b of planets(spec)) expect(b.orbit!.a, `seed ${seed}`).toBeGreaterThan(hot);
      for (const rock of hazard(spec, 'belt')[0]!.rocks) {
        expect(rock.r - rock.radius, `seed ${seed}`).toBeGreaterThan(hot);
      }
      const exotic = spec.pickups.filter((k) => k.kind === 'exotic');
      expect(exotic).toHaveLength(1);
      expect(exotic[0]!.angVel).not.toBe(0);
      const wind = field(spec, 'wind').find((f) => f.body === exotic[0]!.body)!;
      expect(exotic[0]!.r).toBeLessThan(wind.radius);
    }
  });
});

describe('whiteDwarf', () => {
  const list = many('whiteDwarf');
  const dwarf = (s: SystemSpec) => s.bodies.find((b) => b.kind === 'whiteDwarf')!;
  const belt = (s: SystemSpec) => hazard(s, 'belt')[0]!;
  const rockRate = (h: ReturnType<typeof belt>, r: number) =>
    h.dir * h.angVelRef * (h.rRef / r) ** 1.5;

  /** Flies straight past the dwarf at par speed, closest at the minimum tether radius at time `t0`. */
  function reachesMinimum(s: SystemSpec, tier: number, heading: number, t0: number): boolean {
    const h = belt(s);
    const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('whiteDwarf', 0, tier))));
    const min = dwarf(s).anchor!.minRadius + 0.2;
    for (let back = 26; back >= 0; back -= 0.25) {
      const x = min * cos(heading) + back * sin(heading);
      const y = min * sin(heading) - back * cos(heading);
      const t = t0 - back / speed;
      for (const rock of h.rocks) {
        const angle = rock.angle0 + rockRate(h, rock.r) * t;
        const gap = hypot(rock.r * cos(angle) - x, rock.r * sin(angle) - y);
        if (gap <= rock.radius + SHIP_RADIUS_SU) return false;
      }
    }
    return true;
  }

  it('lets a ship through to the tightest swing at least once per rock period', () => {
    for (const { spec, tier, seed } of list) {
      const h = belt(spec);
      const period = TAU / h.angVelRef;
      for (let turn = 0; turn < 3; turn++) {
        const open = Array.from({ length: 40 }, (_, i) => (turn + i / 40) * period).some((t) =>
          reachesMinimum(spec, tier, 0.7, t),
        );
        expect(open, `seed ${seed}, period ${turn}`).toBe(true);
      }
    }
  });

  it('has clear lanes between the rubble rings, with scrap in them', () => {
    for (const { spec } of list) {
      const { rocks } = belt(spec);
      for (const { r, radius } of rocks) {
        expect(r - radius).toBeGreaterThan(8.5);
        expect(r + radius).toBeLessThan(23.5);
      }
      const inLanes = spec.pickups.filter(
        (k) => k.kind === 'scrap' && k.body === dwarf(spec).id && k.r < 22,
      );
      expect(inLanes).toHaveLength(12);
      for (const { r } of inLanes) {
        for (const rock of rocks) {
          expect(Math.abs(rock.r - r)).toBeGreaterThan(rock.radius + SHIP_RADIUS_SU);
        }
      }
    }
  });

  it('moves in about a third of systems, never above 0.45 c, and then outruns everything else', () => {
    const moving = list.filter(({ spec }) => dwarf(spec).orbit);
    expect(moving.length / list.length).toBeGreaterThan(0.2);
    expect(moving.length / list.length).toBeLessThan(0.5);
    for (const { spec } of moving) {
      const speed = orbitBeta(dwarf(spec).orbit!);
      expect(speed).toBeLessThanOrEqual(0.45);
      for (const b of spec.bodies) {
        if (b !== dwarf(spec) && b.orbit) expect(speed).toBeGreaterThan(orbitBeta(b.orbit));
      }
    }
    const node = { ...sampleNode('whiteDwarf', moving[0]!.seed, 0.7), boostFactor: 6 };
    const wild = generateSystem(node, SAMPLE_CONTEXT);
    const { orbit } = dwarf(wild);
    expect(orbitBeta(orbit!)).toBeLessThanOrEqual(0.45 + 1e-9);
  });
});

describe('protoDisk', () => {
  const list = many('protoDisk');

  it('has clear gaps of at least 30 su, each planet riding one with its whole ring', () => {
    for (const { spec, seed } of list) {
      const annuli = field(spec, 'drag');
      expect([2, 3]).toContain(annuli.length);
      for (let i = 1; i < annuli.length; i++) {
        expect(annuli[i]!.inner - annuli[i - 1]!.outer, `seed ${seed}`).toBeGreaterThanOrEqual(30);
      }
      expect([2, 3]).toContain(planets(spec).length);
      for (const b of planets(spec)) {
        const [lo, hi] = [b.orbit!.a - b.anchor!.ringRadius, b.orbit!.a + b.anchor!.ringRadius];
        for (const g of annuli) expect(hi <= g.inner || lo >= g.outer, `seed ${seed}`).toBe(true);
      }
      expect(annuli.at(-1)!.outer).toBeLessThan(spec.radius);
    }
  });

  it('costs 0.04 to 0.08 to cross and about 0.3 for half an orbit', () => {
    const halves: number[] = [];
    for (const { spec, tier } of list) {
      for (const g of field(spec, 'drag')) {
        const cost = (length: number) => flightCost(tier, length, (_, p) => g.k * p);
        const across = cost(g.outer - g.inner);
        expect(across).toBeGreaterThan(0.039);
        expect(across).toBeLessThan(0.081);
        halves.push((g.k * PI * (g.inner + g.outer)) / 2 / C_SU);
      }
    }
    const mean = halves.reduce((a, b) => a + b, 0) / halves.length;
    expect(mean).toBeGreaterThan(0.25);
    expect(mean).toBeLessThan(0.45);
  });

  it('keeps all fuel in the gas and none of the gas in the heat', () => {
    for (const { spec } of list) {
      const annuli = field(spec, 'drag');
      const star = spec.bodies[0]!;
      const widest = annuli.reduce((a, b) => (b.outer - b.inner > a.outer - a.inner ? b : a));
      expect(star.scoop).toMatchObject({ resource: 'fuel', inner: widest.inner });
      expect(star.scoop!.outer).toBe(widest.outer);
      expect(star.scoop!.inner).toBeGreaterThan(star.heat!.radius);
      for (const k of spec.pickups) {
        if (k.kind === 'fuel') {
          expect(annuli.some((g) => g !== widest && k.r > g.inner && k.r < g.outer)).toBe(true);
        }
      }
      for (const h of hazard(spec, 'belt')) {
        for (const rock of h.rocks) {
          expect(annuli.some((g) => rock.r > g.inner && rock.r < g.outer)).toBe(true);
        }
      }
    }
  });
});

describe('triple', () => {
  const list = many('triple');
  const buoyOf = (s: SystemSpec) => s.bodies.find((b) => b.kind === 'station')!;
  const reach = (s: SystemSpec, hub: BodySpec) =>
    Math.max(
      hub.anchor?.ringRadius ?? 0,
      ...s.bodies.filter((b) => b.parent === hub.id).map((b) => b.orbit!.a + b.anchor!.ringRadius),
    );

  it('has a snack pod at the balance point between the two close stars', () => {
    for (const { spec } of list) {
      const pod = spec.pickups.filter((k) => k.kind === 'snacks' && k.body === buoyOf(spec).id);
      expect(pod).toHaveLength(1);
      expect(pod[0]!.r).toBe(0);
    }
  });

  it('has two arenas that never overlap, each with planets', () => {
    for (const { spec, seed } of list) {
      const third = spec.bodies[0]!;
      const buoy = buoyOf(spec);
      const near = closestApproach(spec, third.id, buoy.id);
      expect(near, `seed ${seed}`).toBeGreaterThan(reach(spec, third) + reach(spec, buoy));
      for (const hub of [third, buoy]) {
        const own = planets(spec).filter((b) => b.parent === hub.id);
        expect(own.length).toBeGreaterThanOrEqual(1);
        expect(own.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('is a close pair and a distant third star, in stable proportions', () => {
    for (const { spec } of list) {
      const third = spec.bodies[0]!;
      const [a, b] = spec.bodies.filter((x) => x.kind === 'star' && x !== third);
      const inner = a!.orbit!.a + b!.orbit!.a;
      expect(inner).toBeGreaterThanOrEqual(70);
      expect(inner).toBeLessThanOrEqual(110);
      expect(third.orbit!.a).toBeGreaterThanOrEqual(380);
      expect(third.orbit!.a).toBeLessThanOrEqual(480);
      expect(closestApproach(spec, third.id, buoyOf(spec).id)).toBeGreaterThanOrEqual(3.5 * inner);
      expect(a!.orbit!.period).toBe(b!.orbit!.period);
    }
  });

  // checks.ts treats everything that travels together as one orbit, so rings inside an arena are tested here.
  it('keeps the anchor rings inside each arena apart', () => {
    for (const { spec, seed } of list) {
      const ringed = spec.bodies.filter((b) => b.anchor);
      for (const a of ringed) {
        for (const b of ringed) {
          if (b.id <= a.id) continue;
          const gap = closestApproach(spec, a.id, b.id);
          const need = a.anchor!.ringRadius + b.anchor!.ringRadius;
          expect(gap, `seed ${seed}: ${a.name}, ${b.name}`).toBeGreaterThanOrEqual(need);
        }
      }
    }
  });

  it('puts an entry lane through each arena when a ship at par gets there', () => {
    let good = 0;
    for (const { spec, tier } of list) {
      const speed = C_SU * tanh(parEntryW(sampleParams(sampleNode('triple', 0, tier))));
      const meets = (hub: BodySpec) =>
        spec.entryLanes.some(({ offset }) => {
          const y0 = -Math.sqrt(spec.radius ** 2 - offset ** 2);
          for (let t = 0; t < (2 * -y0) / speed; t += 0.25) {
            const at = transitSim.bodyState(spec, hub.id, t, { ...still });
            if (hypot(at.x - offset, at.y - y0 - speed * t) < reach(spec, hub)) return true;
          }
          return false;
        });
      if (meets(spec.bodies[0]!) && meets(buoyOf(spec))) good++;
    }
    expect(good / list.length).toBeGreaterThan(0.95);
  });

  it('flares only at higher tiers, and only inside the third arena', () => {
    for (const { spec, tier } of list) {
      const flares = hazard(spec, 'flare');
      if (tier < 0.4) expect(flares).toEqual([]);
      for (const e of flares.flatMap((f) => f.events)) {
        expect(e.warn).toBeGreaterThanOrEqual(1.5);
        expect(e.range).toBeLessThanOrEqual(reach(spec, spec.bodies[0]!) + 1e-9);
      }
    }
  });
});

describe('all five', () => {
  const IDS = ['redGiant', 'blueGiant', 'whiteDwarf', 'protoDisk', 'triple'] as const;

  it.each(IDS)('%s offers at least the gain its boost factor promises', (id) => {
    for (const { spec, tier, seed } of many(id, 40)) {
      const p = sampleParams(sampleNode(id, seed, tier));
      const offered = spec.bodies
        .filter((b) => b.anchor && b.orbit)
        .map((b) => {
          const host = spec.bodies[b.parent];
          return atanh(hypot(orbitBeta(b.orbit!), host?.orbit ? orbitBeta(host.orbit) : 0));
        })
        .sort((a, b) => b - a)
        .slice(0, 4)
        .reduce((a, b) => a + b, 0);
      expect(offered, `seed ${seed}`).toBeGreaterThan(0.99 * gainTarget(p));
    }
  });

  // Not the triple: its planet sweeps across the port lane, timed to miss. systems.test.ts flies that.
  it.each(['redGiant', 'blueGiant', 'whiteDwarf', 'protoDisk'] as const)(
    '%s has a fallback that two outer lanes can cross without a scratch',
    (id) => {
      for (const seed of [0, 1, 2]) {
        const spec = ARCHETYPES[id].fallback(sampleParams(sampleNode(id, seed)));
        const lane = spec.entryLanes[2]!.offset;
        for (const b of spec.bodies) {
          const { hi } = radialExtent(spec.bodies, b.id);
          expect(hi + b.radius + SHIP_RADIUS_SU, b.name).toBeLessThan(lane);
        }
      }
    },
  );

  it.each(IDS)('%s has harvest arcs in every system, with the richest pickup last', (id) => {
    for (const { spec, seed } of many(id, 40)) {
      const arcs = spec.bodies.flatMap((b) =>
        (['fuel', 'scrap'] as const).flatMap((kind) => circles(spec, b, kind)),
      );
      const sweeps = arcs.filter((arc) => arc.length >= 5);
      expect(sweeps.length, `seed ${seed}`).toBeGreaterThanOrEqual(2);
      for (const arc of sweeps) {
        expect(arc.at(-1)!.amount / arc[0]!.amount, `seed ${seed}`).toBeCloseTo(2, 6);
      }
    }
  });

  const at = (id: ArchetypeId, tier: number) =>
    Array.from({ length: 16 }, (_, seed) =>
      generateSystem(sampleNode(id, seed, tier), SAMPLE_CONTEXT),
    );
  const mean = (list: SystemSpec[], of: (s: SystemSpec) => number) =>
    list.reduce((sum, s) => sum + of(s), 0) / list.length;
  const rocks = (s: SystemSpec) => hazard(s, 'belt').reduce((n, h) => n + h.rocks.length, 0);
  const heat = (s: SystemSpec) => s.bodies.reduce((n, b) => Math.max(n, b.heat?.rate ?? 0), 0);
  const flares = (s: SystemSpec) => hazard(s, 'flare').length;

  it.each([
    ['redGiant', 'heat', heat],
    ['blueGiant', 'heat', heat],
    ['blueGiant', 'rocks', rocks],
    ['whiteDwarf', 'rocks', rocks],
    ['protoDisk', 'rocks', rocks],
    ['triple', 'flares', flares],
  ] as const)('%s gets harder with tier: more %s', (id, _, of) => {
    expect(mean(at(id, 1), of)).toBeGreaterThan(1.4 * mean(at(id, 0), of));
  });

  // Needs `certify` from item B1, which is not merged yet: at least 95% of 40 seeds per archetype
  // should be certified within 3 attempts.
  it.todo('is certified within 3 attempts for 95% of seeds');
});
