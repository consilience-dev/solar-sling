import { describe, expect, it } from 'vitest';
import { cruise } from '@/sim';
import { createPilot, fly, type PilotStyle } from './pilots';
import { balance, cases, nameOf, quantiles } from './testing';

/** Hundreds of simulated flights take longer than the default limit on a busy machine. */
const SLOW = 120_000;

/** Every fifth leg of eleven maps, so all regions and tiers, and every route out of it. */
const routes = cases
  .filter((_, i) => i % 5 === 0)
  .flatMap((c) => c.edges.map((edge) => ({ ...c, edge })));

const flyAll = (style: PilotStyle | 'fair') =>
  routes.map((c) => ({
    c,
    end: fly(
      c.leg,
      c.edge.to,
      c.edge.bearing,
      c.w,
      balance,
      // The sim's own autopilot is the fairness test for legs.
      style === 'fair' ? cruise.createAutopilot() : createPilot(style),
    ),
  }));

describe('flying the generated legs', () => {
  it('lets a pilot who looks ahead cross every leg unharmed', { timeout: SLOW }, () => {
    for (const { c, end } of flyAll('fair')) {
      expect(end.outcome, nameOf(c)).toBe('arrived');
      expect(end.arrivedNode, nameOf(c)).toBe(c.edge.to);
      expect(end.towed, nameOf(c)).toBe(false);
      expect(end.damageTaken, nameOf(c)).toBe(0);
      expect(end.ringState.filter((state) => state === 1).length, nameOf(c)).toBe(3);
    }
  });

  it('pays for leaving the safe way', { timeout: SLOW }, () => {
    const prizes = flyAll('greedy').map(({ end }) => end.pickupCount);
    console.log(`prizes per leg: ${quantiles(prizes)}`);
    expect(prizes.filter((n) => n > 0).length / prizes.length).toBeGreaterThan(0.8);
  });

  it('hurts a pilot who only looks at the rings', { timeout: SLOW }, () => {
    const flights = flyAll('blind');
    const hurt = flights.filter(({ end }) => end.damageTaken > 0).length / flights.length;
    console.log(`flying blind gets hurt on ${(hurt * 100).toFixed(0)}% of the routes`);
    expect(hurt).toBeGreaterThan(0.8);
  });
});
