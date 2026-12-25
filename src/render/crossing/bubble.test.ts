import { describe, expect, it } from 'vitest';
import { LEVELS } from '../celestial/lightspeed/trip';
import { bubbleLevel } from './bubble';
import { type SampleCrossing, sampleCrossing } from './sample';

const CROSSINGS: SampleCrossing[] = [
  { ly: 4.2, short: 4 },
  { ly: 4.2, short: 0, k: 0.2 },
  { ly: 27_000, short: 2 },
];

describe('the bubble through a crossing', () => {
  it('is not there at the gate and at the arrival, and stays between the burns', () => {
    for (const sample of CROSSINGS) {
      const { at, total } = sampleCrossing(sample);
      for (const seconds of [-1, 0, total, total + 1])
        expect(bubbleLevel(at(seconds), 'bubble')).toBe(0);
      expect(bubbleLevel(at(total / 2), 'bubble')).toBeCloseTo(LEVELS.black, 5);
    }
  });

  it('grows and shrinks without a jump, and never faster than an eye can follow', () => {
    const step = 1 / 60;
    for (const end of ['bubble', 'point'] as const)
      for (const sample of CROSSINGS) {
        const { at, total } = sampleCrossing(sample);
        for (let s = -0.1; s < total; s += step) {
          const change = bubbleLevel(at(s + step), end) - bubbleLevel(at(s), end);
          expect(Math.abs(change)).toBeLessThan(0.12);
          if (s + step < total / 2) expect(change).toBeGreaterThanOrEqual(0);
        }
      }
  });

  it('goes on to a point only when asked', () => {
    const { at, total } = sampleCrossing({ ly: 4.2, short: 4 });
    expect(bubbleLevel(at(total / 2), 'point')).toBeGreaterThan(5);
  });
});
