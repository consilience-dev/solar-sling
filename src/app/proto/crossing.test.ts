import { describe, expect, it } from 'vitest';
import { crossingAhead, crossingSeconds } from './crossing';

describe('The crossing ahead', () => {
  it('takes the seconds of the planner’s table for 4 light-years', () => {
    const seconds = [1, 2, 4, 8, 16].map((charge) => Number(crossingSeconds(charge, 4).toFixed(1)));
    expect(seconds).toEqual([21.3, 16.4, 14.2, 13.4, 13.2]);
    expect(crossingSeconds(40, 4)).toBe(crossingSeconds(16, 4));
  });

  it('says nothing while the gate is shut, then the seconds and what a second in the light saves', () => {
    expect(crossingAhead({ charge: 0.99, light: 0.2 })).toEqual({ seconds: null, rate: null });
    const { seconds, rate } = crossingAhead({ charge: 1.1, light: 0.2 });
    expect(seconds).toBe(crossingSeconds(1.1));
    expect((seconds! - crossingSeconds(1.1 + 0.2 * 0.01)) / 0.01).toBeCloseTo(rate!, 1);
    expect(crossingAhead({ charge: 1.1, light: 0 }).rate).toBeNull();
  });

  it('pays less than its own time once the charge is high', () => {
    expect(crossingAhead({ charge: 1, light: 0.3 }).rate).toBeGreaterThan(1);
    expect(crossingAhead({ charge: 4, light: 0.3 }).rate).toBeLessThan(1);
  });
});
