import { describe, expect, it } from 'vitest';
import { Recent, TapTest } from './delay';

describe('the delay check', () => {
  it('looks back on the last frames only', () => {
    const frames = new Recent();
    frames.add(500);
    for (let i = 0; i < 120; i++) frames.add(i % 2 ? 16 : 18);
    expect(frames.mean).toBeCloseTo(17, 6);
    expect(frames.worst).toBe(18);
  });

  it('gives the mean offset of ten taps to the flash nearest to each', () => {
    const test = new TapTest();
    test.start(5);
    expect(test.isLit(5.05)).toBe(true);
    expect(test.isLit(5.4)).toBe(false);
    // The first flashes are for finding the beat.
    test.tap(5.9);
    expect(test.left).toBe(10);
    for (let i = 3; i < 13; i++) test.tap(5 + i * 0.8 + (i % 2 ? 0.05 : -0.01));
    expect(test.mean).toBeCloseTo(0.02, 6);
    expect(test.isRunning).toBe(false);
    expect(test.isLit(13)).toBe(false);
  });
});
