import { describe, expect, it } from 'vitest';
import { CrossingAhead, crossingSeconds } from './crossing';

describe('The crossing ahead', () => {
  it('takes the seconds of the planner’s table for 4 light-years', () => {
    const seconds = [1, 2, 4, 8, 16].map((charge) => Number(crossingSeconds(charge, 4).toFixed(1)));
    expect(seconds).toEqual([21.3, 16.4, 14.2, 13.4, 13.2]);
    expect(crossingSeconds(40, 4)).toBe(crossingSeconds(16, 4));
  });

  it('says nothing while the gate is shut, then what the light saves', () => {
    const ahead = new CrossingAhead();
    expect(ahead.update({ charge: 0, light: 0.2 }, 0.1)).toEqual({
      seconds: null,
      change: 0,
      rate: null,
    });
    expect(ahead.update({ charge: 0.99, light: 0.2 }, 0.1).seconds).toBeNull();
    const first = ahead.update({ charge: 1.01, light: 0.2 }, 0.1);
    const later = ahead.update({ charge: 1.1, light: 0.2 }, 0.5);
    expect(later.change).toBeCloseTo(crossingSeconds(1.1) - first.seconds!, 9);
    // The rate is the change of a second in this light.
    const next = ahead.update({ charge: 1.102, light: 0.2 }, 0.01);
    expect((later.seconds! - next.seconds!) / 0.01).toBeCloseTo(later.rate!, 1);
  });

  it('keeps the change for a moment out of the light, and starts again with the next pass', () => {
    const ahead = new CrossingAhead();
    ahead.update({ charge: 1, light: 0.2 }, 0.1);
    ahead.update({ charge: 2, light: 0.2 }, 0.1);
    const out = ahead.update({ charge: 2, light: 0 }, 1);
    expect(out.rate).toBeNull();
    expect(out.change).toBeCloseTo(crossingSeconds(2) - crossingSeconds(1), 9);
    expect(ahead.update({ charge: 2, light: 0 }, 2).change).toBe(0);
    expect(ahead.update({ charge: 2, light: 0.1 }, 0.1).change).toBe(0);
  });

  it('pays less than its own time once the charge is high', () => {
    const rate = (charge: number) => new CrossingAhead().update({ charge, light: 0.3 }, 0.1).rate!;
    expect(rate(1)).toBeGreaterThan(1);
    expect(rate(4)).toBeLessThan(1);
  });
});
