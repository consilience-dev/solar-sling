import { describe, expect, it } from 'vitest';
import {
  aboardAfter,
  chargeFor,
  crossingAt,
  planCrossing,
  secondsAboard,
  showingOf,
  shownAfter,
} from './index';

const c = planCrossing(4.2, 1);

describe('the cruise', () => {
  it('shows any coast in two seconds, and burn and brake as they are', () => {
    for (const charge of [0.3, 1, 2]) {
      const one = planCrossing(4.2, charge);
      const shown = showingOf(one);
      expect(shown.coast).toBe(2);
      expect(shown.total).toBeCloseTo(2 * one.burn + 2, 12);
      expect(aboardAfter(one, shown, one.burn)).toBe(one.burn);
      expect(aboardAfter(one, shown, one.burn + 2)).toBeCloseTo(one.burn + one.coast, 9);
      expect(aboardAfter(one, shown, shown.total)).toBe(one.aboard);
    }
  });

  it('shows a coast below two seconds, or a full burn, second for second', () => {
    for (const short of [0, 1]) {
      const one = planCrossing(4.2, chargeFor(short));
      expect(one.coast).toBeLessThan(2);
      const shown = showingOf(one);
      expect(shown.rate).toBe(1);
      for (const t of [0, 3, 4.1, 7]) expect(aboardAfter(one, shown, t)).toBeCloseTo(t, 12);
    }
  });

  it('lets the ship clock count every second of the coast', () => {
    const shown = showingOf(c);
    let aboard = 0;
    for (let i = 0; crossingAt(c, aboard).part !== 'arrived'; i++) {
      if (i > 2000) throw new Error('never arrives');
      aboard = aboardAfter(c, shown, shownAfter(c, shown, aboard) + 1 / 60);
    }
    expect(aboard).toBe(secondsAboard(4.2, 1));
  });

  it('goes from the one clock to the other and back', () => {
    for (const shown of [showingOf(c), showingOf(c, Number.POSITIVE_INFINITY)])
      for (let t = 0; t <= shown.total; t += 0.37)
        expect(shownAfter(c, shown, aboardAfter(c, shown, t))).toBeCloseTo(t, 9);
  });
});
