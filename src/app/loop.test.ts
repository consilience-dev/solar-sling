import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts';
import { FixedLoop } from './loop';

/** Ticks run for a list of frame times. */
function count(loop: FixedLoop, frames: number[]): number {
  let ticks = 0;
  for (const dt of frames)
    loop.advance(dt, () => {
      ticks++;
      return true;
    });
  return ticks;
}

describe('FixedLoop', () => {
  it.each([
    ['60 Hz', 1 / 60, 60, 120],
    ['144 Hz', 1 / 144, 144, 120],
    ['37 Hz', 1 / 37, 37, 120],
    ['240 Hz', 1 / 240, 240, 120],
  ])('runs 120 ticks in one second at %s', (_, dt, frames, ticks) => {
    const got = count(new FixedLoop(), Array(frames).fill(dt));
    expect(Math.abs(got - ticks)).toBeLessThanOrEqual(1);
  });

  it('runs exactly two ticks per 60 Hz frame', () => {
    const loop = new FixedLoop();
    for (let i = 0; i < 1000; i++) expect(count(loop, [1 / 60])).toBe(2);
  });

  it('runs at most eight ticks per frame and drops the rest', () => {
    const loop = new FixedLoop();
    expect(count(loop, [1])).toBe(24);
    expect(count(loop, [0])).toBe(0);
  });

  it('ignores negative and broken frame times', () => {
    expect(count(new FixedLoop(), [-1, Number.NaN, Number.POSITIVE_INFINITY])).toBe(0);
  });

  it('returns how far between two ticks the frame lies', () => {
    expect(new FixedLoop().advance(DT * 1.25, () => true)).toBeCloseTo(0.25, 9);
  });

  it('stops for the frame when a tick says so', () => {
    const loop = new FixedLoop();
    let ticks = 0;
    const alpha = loop.advance(DT * 5.5, () => ++ticks < 2);
    expect(ticks).toBe(2);
    expect(alpha).toBe(0);
  });

  it('freezes for a hit and slows down after a perfect release', () => {
    const second = Array(100).fill(0.01);
    const hit = new FixedLoop();
    hit.hitStop();
    expect(count(hit, second)).toBeCloseTo(120 * 0.94, -0.5);
    const slow = new FixedLoop();
    slow.stretch();
    expect(count(slow, second)).toBeCloseTo(120 * (0.7 + 0.3 * 0.8), -0.5);
  });

  it('honours the game speed setting', () => {
    const loop = new FixedLoop();
    loop.gameSpeed = 0.7;
    expect(Math.abs(count(loop, Array(100).fill(0.01)) - 84)).toBeLessThanOrEqual(1);
  });
});
