import { describe, expect, it } from 'vitest';
import type { CruisePolicy } from '@/contracts/bots';
import { cruise } from '@/sim';
import { createBlindPilot, createLatePilot, fly } from './pilots';
import { balance, cases, casesOf, mapOf, nameOf } from './testing';

/** Hundreds of simulated flights take longer than the default limit on a busy machine. */
const SLOW = 120_000;

/** Every fifth leg of eleven maps, so all regions and tiers, and every route out of it. */
const routes = cases
  .filter((_, i) => i % 5 === 0)
  .flatMap((c) => c.edges.map((edge) => ({ ...c, edge })));

const flyAll = (createPolicy: () => CruisePolicy, speed = 1) =>
  routes.map((c) => ({
    c,
    end: fly(c.leg, c.edge.to, c.edge.bearing, c.w * speed, balance, createPolicy()),
  }));

describe('flying the generated legs', () => {
  it.each([0.7, 1, 1.25])(
    'lets the autopilot cross every leg unharmed at %f par',
    {
      timeout: SLOW,
    },
    (speed) => {
      for (const { c, end } of flyAll(() => cruise.createAutopilot(), speed)) {
        expect(end.outcome, nameOf(c)).toBe('arrived');
        expect(end.arrivedNode, nameOf(c)).toBe(c.edge.to);
        expect(end.towed, nameOf(c)).toBe(false);
        expect(end.damageTaken, nameOf(c)).toBe(0);
      }
    },
  );

  it('lets a pilot who takes risks win the exotic matter of nearly every leg', {
    timeout: SLOW,
  }, () => {
    const won = new Map<string, boolean>();
    for (const { c, end } of flyAll(() => cruise.createAutopilot({ takesPrizes: true }))) {
      won.set(nameOf(c), won.get(nameOf(c)) || end.collected.exotic > 0);
    }
    const share = [...won.values()].filter(Boolean).length / won.size;
    console.log(`exotic matter won on ${(share * 100).toFixed(0)}% of the legs`);
    expect(share).toBeGreaterThan(0.85);
  });

  it('hurts a pilot who only looks at the rings', { timeout: SLOW }, () => {
    const flights = flyAll(createBlindPilot);
    const hurt = flights.filter(({ end }) => end.damageTaken > 0).length / flights.length;
    console.log(`flying blind gets hurt on ${(hurt * 100).toFixed(0)}% of the routes`);
    expect(hurt).toBeGreaterThan(0.9);
  });

  const idle: CruisePolicy = {
    reset() {},
    act(_, out) {
      Object.assign(out, { yaw: 0, pitch: 0, boost: false, dodge: false });
    },
  };

  it('hits a ship that never steers, but not to death', { timeout: SLOW }, () => {
    const flights = flyAll(() => idle);
    const share = (is: (damage: number) => boolean) =>
      flights.filter(({ end }) => is(end.damageTaken)).length / flights.length;
    const lost = share((damage) => damage >= balance.run.start.hull);
    console.log(`without steering, ${(share((d) => d > 0) * 100).toFixed(0)}% of flights are hit`);
    expect(share((damage) => damage > 0)).toBeGreaterThan(0.9);
    expect(lost).toBeLessThan(0.05);
  });

  it('never takes a full hull on the first leg of a run, not even a Spicy one', {
    timeout: SLOW,
  }, () => {
    const least = balance.run.start.hull + balance.difficulty.spicy.hullBonus;
    // Maps whose first leg used to cost three hull points.
    const worst = [
      ...[84, 112, 129, 131, 159].map((seed) => mapOf(seed, seed % 2 ? 'snack' : 'full')),
      // A burning cloud between two rocks, a bounce off a body, and rocks that come later than on paper.
      ...[28, 30, 84, 93, 120].map((seed) => mapOf(seed, 'snack')),
    ].flatMap(casesOf);
    for (const c of [...cases, ...worst].filter(({ map, node }) => map.nodes[node]!.layer === 0)) {
      for (const { to, bearing } of c.edges) {
        for (const pilot of [idle, createBlindPilot()]) {
          for (const speed of [0.7, 1, 1.25]) {
            const end = fly(c.leg, to, bearing, c.w * speed, balance, pilot);
            expect(end.damageTaken, nameOf(c)).toBeLessThan(least);
          }
        }
      }
    }
  });

  it('costs an ordinary player some hull, more toward the core', { timeout: SLOW }, () => {
    const flights = flyAll(() => createLatePilot(1, 0.3));
    const lost = (isLate: boolean) => {
      const group = flights.filter(({ c }) => c.tier >= 0.7 === isLate);
      return group.reduce((sum, { end }) => sum + end.damageTaken, 0) / group.length;
    };
    const [early, late] = [lost(false), lost(true)];
    console.log(
      `an ordinary player loses ${early.toFixed(2)} and ${late.toFixed(2)} hull a flight`,
    );
    expect(early).toBeGreaterThan(0.1);
    expect(early).toBeLessThan(0.7);
    expect(late).toBeGreaterThan(0.3);
    expect(late).toBeLessThan(1);
  });
});
