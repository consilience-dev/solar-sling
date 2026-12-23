import { describe, expect, it } from 'vitest';
import type { CruisePolicy } from '@/contracts/bots';
import { cruise } from '@/sim';
import { createBlindPilot, createLatePilot, fly } from './pilots';
import { balance, cases, nameOf } from './testing';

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
