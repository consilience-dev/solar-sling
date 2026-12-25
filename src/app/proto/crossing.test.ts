import { describe, expect, it } from 'vitest';
import { arrivalSeconds, crossingAhead, crossingSeconds, lightYearsFor } from './crossing';

describe('The crossing ahead', () => {
  it('takes the seconds of the planner’s table for 4 light-years', () => {
    const seconds = [1, 2, 4, 8, 16].map((charge) => Number(crossingSeconds(charge, 4).toFixed(1)));
    expect(seconds).toEqual([16.8, 11.9, 9.6, 8.5, 8.2]);
    expect(crossingSeconds(40, 4)).toBe(crossingSeconds(30, 4));
  });

  it('says nothing while the gate is shut, then the seconds and what a second in the light saves', () => {
    expect(crossingAhead({ charge: 0.99, light: 0.2 })).toEqual({ seconds: null, rate: null });
    const { seconds, rate } = crossingAhead({ charge: 1.1, light: 0.2 });
    expect(seconds).toBe(crossingSeconds(1.1));
    expect((seconds! - crossingSeconds(1.1 + 0.2 * 0.01)) / 0.01).toBeCloseTo(rate!, 1);
    expect(crossingAhead({ charge: 1.1, light: 0 }).rate).toBeNull();
  });

  it('gives the time at the next star, which climbs with a shut gate and does not jump as it opens', () => {
    expect(arrivalSeconds(5, 0.1)).toBe(5 + crossingSeconds(1));
    expect(arrivalSeconds(10, 0.999)).toBe(arrivalSeconds(10, 1));
    // In light that pays, it falls while the clock goes on.
    expect(arrivalSeconds(11, 1.2)).toBeLessThan(arrivalSeconds(10, 1));
    // A ghost has its charge in hundredths.
    expect(arrivalSeconds(10, 1.1283)).toBe(arrivalSeconds(10, 1.13));
  });

  it('pays less than its own time once the charge is high', () => {
    expect(crossingAhead({ charge: 1, light: 0.3 }).rate).toBeGreaterThan(1);
    expect(crossingAhead({ charge: 4, light: 0.3 }).rate).toBeLessThan(1);
  });

  it('goes farther where a gate asks for more', () => {
    // Such a gate stands before a longer crossing, and its mark is the same share of that crossing's full burn.
    expect([lightYearsFor(2.8), lightYearsFor(7.3)].map(Math.round)).toEqual([12, 31]);
    expect(arrivalSeconds(5, 0.1, 7.3)).toBe(5 + crossingSeconds(1, lightYearsFor(7.3)));
    expect(arrivalSeconds(5, 14.6, 7.3)).toBe(5 + crossingSeconds(2, lightYearsFor(7.3)));
    // The full burn takes 8.1 s of the ship's time over 4.2 light-years and 8.9 over 31, by the physicists.
    expect(crossingSeconds(40)).toBeCloseTo(8.1, 1);
    expect(crossingSeconds(40, lightYearsFor(7.3))).toBeCloseTo(8.9, 1);
  });
});
