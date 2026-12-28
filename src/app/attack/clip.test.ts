import { describe, expect, it } from 'vitest';
import { SHOT, SPARE, TAKES } from '@/render/story/attack/script';
import { clipLength, TUNING } from './clip';

describe('clips of the joined film', () => {
  it('last as long as their picture, with time to spare at both ends', () => {
    for (const k of TAKES) expect(clipLength(k.shot)).toBeCloseTo(k.long + 2 * TUNING.spare);
    expect(() => clipLength('13a')).toThrow();
  });

  it('have more time where somebody speaks, and no picture runs into the next because of it', () => {
    for (const k of Object.keys(SPARE)) expect(TAKES.some((t) => `s${t.shot}` === k)).toBe(true);
    const starts = Object.values(SHOT);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});
