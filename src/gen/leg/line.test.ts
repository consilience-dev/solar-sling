import { expect, it } from 'vitest';
import { createLinePilot, fly } from './pilots';
import { balance, cases, median, quantiles } from './testing';

/** Hundreds of simulated flights take longer than the default limit on a busy machine. */
const SLOW = 60_000;

it('pays about 10 fuel to a pilot who keeps to one true line', { timeout: SLOW }, () => {
  const fuel = cases.flatMap((c) =>
    c.edges.map(({ to, bearing }) => {
      return fly(c.leg, to, bearing, c.w, balance, createLinePilot()).padFuel;
    }),
  );
  console.log(`fuel along one true line: ${quantiles(fuel)}`);
  expect(median(fuel)).toBeGreaterThanOrEqual(8);
  expect(median(fuel)).toBeLessThanOrEqual(12);
});
