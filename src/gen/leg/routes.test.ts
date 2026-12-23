import { describe, expect, it } from 'vitest';
import type { LegSpec } from '@/contracts/cruise';
import { createPadRouter, fly } from './pilots';
import { balance, cases, median, nameOf, quantiles } from './testing';

/** A few thousand simulated flights take longer than the default limit on a busy machine. */
const SLOW = 60_000;

const fuelOf = (leg: LegSpec): number =>
  leg.pickups.filter((p) => p.kind === 'fuel').reduce((sum, p) => sum + p.amount, 0);

/** Flying every way in and out is done on every third leg, to save time. */
const EVERY = 3;

describe('fuel on the generated legs', () => {
  it('pays 30 to 40 fuel on a good route', { timeout: SLOW }, () => {
    const greedy: number[] = [];
    const burned: number[] = [];
    const damage: number[] = [];
    const best: number[] = [];
    for (const [i, c] of cases.entries()) {
      let top = 0;
      for (const { to } of c.edges) {
        // The good route may lead from one line to another, so every way out and in counts.
        for (const exit of c.edges) {
          if (exit.to !== to && i % EVERY !== 0) continue;
          const flight = fly(c.leg, to, exit.bearing, c.w, balance, createPadRouter());
          expect(flight.end.outcome, nameOf(c)).toBe('arrived');
          top = Math.max(top, flight.padFuel);
          if (exit.to !== to) continue;
          greedy.push(flight.padFuel);
          burned.push(flight.burned);
          damage.push(flight.end.damageTaken);
        }
      }
      if (i % EVERY === 0) best.push(top);
    }
    console.log(
      [
        `fuel on offer:            ${quantiles(cases.map((c) => fuelOf(c.leg)))}`,
        `greedy, one destination:  ${quantiles(greedy)}`,
        `greedy, burned steering:  ${quantiles(burned)}`,
        `greedy, hull lost:        ${quantiles(damage)}`,
        `greedy, best route:       ${quantiles(best)}`,
      ].join('\n'),
    );
    expect(median(best)).toBeGreaterThanOrEqual(30);
    expect(median(best)).toBeLessThanOrEqual(40);
  });
});
