import { describe, expect, it } from 'vitest';
import { hypot } from './hypot.js';

describe('hypot', () => {
  it('gives what Math.hypot gives, for any number of numbers', () => {
    let v = 0.37;
    const next = () => {
      v = (v * 997.13 + 0.71) % 1;
      return (v - 0.5) * 400;
    };
    for (let i = 0; i < 700; i++) {
      const list = Array.from({ length: i % 7 }, next);
      const right = Math.hypot(...list);
      expect(Math.abs(hypot(...list) - right)).toBeLessThanOrEqual(right * 1e-15);
    }
  });
});
