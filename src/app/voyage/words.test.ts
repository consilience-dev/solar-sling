import { describe, expect, it } from 'vitest';
import { voyage } from '@/sim';
import { lengthWords, speedWords, timeWords } from './words';

describe('the display', () => {
  it('gives each size of world its own unit', () => {
    expect(lengthWords(-1)).toBe('0 m');
    expect(lengthWords(412.4)).toBe('412 m');
    expect(lengthWords(8_250)).toBe('8.25 km');
    expect(lengthWords(5.46e10)).toBe('54.6 million km');
    expect(lengthWords(5.2 * voyage.AU)).toBe('5.20 au');
    expect(lengthWords(4.25 * voyage.LIGHT_YEAR)).toBe('4.25 light-years');
  });

  it('never says that the ship reaches light speed exactly', () => {
    expect(speedWords(110)).toBe('110 m/s');
    expect(speedWords(7_800)).toBe('7.80 km/s');
    expect(speedWords(1e4 * voyage.LIGHT_SPEED)).toMatch(/^light speed, time .+ times slower$/);
  });

  it('reads a clock from seconds to years', () => {
    expect(timeWords(9.94)).toBe('9.9 s');
    expect(timeWords(125)).toBe('2 min 05 s');
    expect(timeWords(7_200)).toBe('2.00 hours');
    expect(timeWords(4.25 * 31_557_600)).toBe('4.25 years');
  });
});
