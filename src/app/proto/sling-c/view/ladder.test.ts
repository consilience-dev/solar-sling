import { describe, expect, it } from 'vitest';
import { barAt, formatChange, formatPercent, placeOn, RUNGS, rungsCrossed } from './ladder';

describe('the readout', () => {
  it('gains one decimal per rung', () => {
    expect(formatPercent(0.31)).toBe('30%');
    expect(formatPercent(1.7)).toBe('93.5%');
    expect(formatPercent(3)).toBe('99.50%');
    expect(formatPercent(4.2)).toBe('99.955%');
  });
  it('reads exactly the rung when a rung is crossed, and never before', () => {
    expect(RUNGS.map((r) => formatPercent(r))).toEqual(['90.0%', '99.00%', '99.900%', '99.9900%']);
    expect(RUNGS.map((r) => formatPercent(r - 1e-4))).toEqual([
      '89%',
      '98.9%',
      '99.89%',
      '99.989%',
    ]);
  });
  it('never falls as the ship gets faster', () => {
    let last = 0;
    for (let w = 0; w < 5; w += 0.001) {
      const now = Number.parseFloat(formatPercent(w));
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });
  it('shows a sling as the difference of the two readings', () => {
    expect(formatChange(0.31, 0.6)).toBe('+23%');
    expect(formatChange(0.6, 0.49)).toBe('−8%');
    expect(formatChange(1.4, 1.7)).toBe('+5%');
    expect(formatChange(3, 3.3)).toBe('+0.22%');
  });
});

describe('the bar', () => {
  it('runs from the last rung to the next', () => {
    expect(barAt(0.5)).toMatchObject({ from: 0, to: 1.47, toName: '90%' });
    expect(barAt(1.47)).toMatchObject({ from: 1.47, to: 2.65, fromName: '90%', toName: '99%' });
    expect(barAt(5)).toMatchObject({ to: 4.95, toName: '99.99%' });
    expect(rungsCrossed(5)).toBe(4);
  });
  it('moves by equal steps for equal steps of rapidity', () => {
    const bar = barAt(0.5);
    expect(placeOn(bar, 0.6) - placeOn(bar, 0.5)).toBeCloseTo(
      placeOn(bar, 1.2) - placeOn(bar, 1.1),
    );
    expect(placeOn(bar, 9)).toBe(1);
  });
});
