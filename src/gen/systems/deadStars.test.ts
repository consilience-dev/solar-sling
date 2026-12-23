/**
 * What the pulsar, black hole, X-ray binary and supernova remnant have in common, flown in the real sim.
 * The validity of 300 seeds each is covered by systems.test.ts, for every archetype.
 */
import { describe, expect, it } from 'vitest';
import { CODEX } from '@/content';
import type { SystemSpec } from '@/contracts/system';
import { hypot, wrapPi } from '@/core';
import { transitSim } from '@/sim/transit';
import { passThroughLane } from './checks';
import { ARCHETYPES, systemProblems } from './index';
import { parEntryW } from './kit';
import { fairness, samples } from './testing-g5';

const IDS = ['pulsar', 'blackHole', 'xrayBinary', 'supernovaRemnant'] as const;
const SEEDS = 100;
const TIMEOUT_MS = 30_000;

/** Hazards that already cover the start of a lane as the ship enters. */
function entryProblems(spec: SystemSpec): string[] {
  const bad: string[] = [];
  for (const lane of spec.entryLanes) {
    const y = -Math.sqrt(spec.radius * spec.radius - lane.offset * lane.offset) + 2;
    const r = hypot(lane.offset, y);
    for (const b of spec.bodies) {
      const reach = (b.orbit ? b.orbit.a * (1 + b.orbit.e) : 0) + (b.heat?.radius ?? 0);
      if (b.heat && r < reach) bad.push(`${lane.label} starts in the heat of ${b.name}`);
    }
    for (const h of spec.hazards) {
      if (h.kind === 'shell' && Math.abs(-h.t0 * h.speed - r) < h.thickness) {
        bad.push(`${lane.label} starts in a shell`);
      }
      if (h.kind === 'jet' && r < spec.bodies[h.body]!.orbit!.a + h.length) {
        bad.push(`${lane.label} starts in a jet`);
      }
    }
  }
  return bad;
}

describe.each(IDS)('%s', (id) => {
  const all = samples(id, SEEDS);

  it(
    `${SEEDS} seeds pass every rule, start clear of hazards and rarely need the fallback`,
    () => {
      let fallbacks = 0;
      for (const { seed, spec, p } of all) {
        expect(systemProblems(spec, p), `seed ${seed}`).toEqual([]);
        expect(entryProblems(spec), `seed ${seed}`).toEqual([]);
        if (JSON.stringify(spec) === JSON.stringify(ARCHETYPES[id].fallback(p))) fallbacks++;
      }
      expect(fallbacks).toBeLessThanOrEqual(SEEDS / 100);
    },
    TIMEOUT_MS,
  );

  it('has chains in the fallback too', () => {
    for (const { seed, p } of all.slice(0, 40)) {
      const pegs = ARCHETYPES[id].fallback(p).bodies.filter((b) => b.anchor);
      expect(pegs.length, `seed ${seed}`).toBeGreaterThanOrEqual(9);
    }
  });

  it('leaves a cool band inside the ring of every collapsed body', () => {
    for (const { spec, seed } of all) {
      for (const b of spec.bodies) {
        if (!b.anchor || !b.heat || b.kind === 'star') continue;
        expect(b.heat.radius / b.anchor.ringRadius, `seed ${seed}, ${b.name}`).toBeLessThan(0.75);
      }
    }
  });

  it(
    'is fair: no input survives untouched, one plain swing survives at least 98 times in 100',
    () => {
      const result = fairness(all, ({ spec, p }) => passThroughLane(spec, p));
      expect(result.untouched).toBeGreaterThanOrEqual(0.98);
      expect(result.oneSwing).toBeGreaterThanOrEqual(0.98);
    },
    TIMEOUT_MS,
  );

  it('has a codex entry', () => {
    expect(CODEX.some((entry) => entry.key === all[0]!.spec.codexKey)).toBe(true);
  });

  // Item B1 owns the certifier. Enable this as soon as `certify` is on main.
  it.skip('certifies at least 95% of 40 seeds within 3 attempts (needs B1)', () => {});
});

it('wraps angles for the hazard checks', () => expect(wrapPi(7)).toBeLessThan(Math.PI));

/** The arrival chart suggests the centre lane, so its beams must not come as a surprise. */
describe.each(['pulsar', 'supernovaRemnant'] as const)('%s: the beams', (id) => {
  it('miss a ship that does nothing in the centre lane at par', () => {
    for (const { spec, p, seed } of samples(id, 60)) {
      if (!spec.hazards.some((h) => h.kind === 'beam')) continue;
      const s = transitSim.create(
        { ...spec, pickups: [] },
        { lane: 1, w: parEntryW(p) },
        p.balance.ship,
        { ...p.balance.run.start },
        p.balance,
      );
      while (!s.outcome) {
        transitSim.step(s, { anchor: false, steer: 0, boost: false });
        const beams = s.events.filter((e) => e.type === 'damage' && e.cause === 'beam');
        expect(beams, `seed ${seed}, t ${s.t}`).toEqual([]);
      }
    }
  });
});
