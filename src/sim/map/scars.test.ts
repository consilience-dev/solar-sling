import { describe, expect, it } from 'vitest';
import type { Dir } from '../flight/index';
import { firstTouch, MOST_SCARS, type Scar, scarHeat, scarRadius, withScar } from './scars';

describe('the mark of a hit', () => {
  it('leaves the marks of a copy alone, and keeps the latest', () => {
    const scar: Scar = { rock: 0, x: 0, y: 0, z: 1, out: [0, 0, 1], t: 0, speed: 100 };
    const first = withScar([], scar);
    let all = first;
    for (let t = 1; t <= 20; t++) all = withScar(all, { ...scar, t });
    expect(first).toHaveLength(1);
    expect(all).toHaveLength(MOST_SCARS);
    expect(all.at(-1)!.t).toBe(20);
  });

  it('is larger and hotter after a harder hit, and cools without ever warming up again', () => {
    expect(scarRadius({ speed: 400 })).toBeGreaterThan(scarRadius({ speed: 200 }));
    expect(scarHeat({ speed: 300, t: 5 }, 5)).toBeGreaterThan(scarHeat({ speed: 100, t: 5 }, 5));
    let last = Infinity;
    for (let now = 5; now < 300; now += 5) {
      const heat = scarHeat({ speed: 300, t: 5 }, now);
      expect(heat).toBeLessThan(last);
      expect(heat).toBeGreaterThan(250);
      last = heat;
    }
    // Too cold to glow in the end.
    expect(last).toBeLessThan(800);
  });
});

describe('the first touch of a ball', () => {
  const step: Dir = [0, 0, 10];
  it('is straight on for a ship that comes at its middle', () => {
    const { out, speed } = firstTouch([0, 0, -12], step, 5);
    expect(out[2]).toBeCloseTo(-1, 9);
    expect(speed).toBeCloseTo(10, 9);
  });
  it('is where the ship came in, even if it went through within the step', () => {
    const { out, speed } = firstTouch([3, 0, -5], step, 5);
    expect(out[0]).toBeCloseTo(0.6, 9);
    expect(out[2]).toBeCloseTo(-0.8, 9);
    expect(speed).toBeCloseTo(8, 9);
  });
  it('has an answer for a ship at the very middle that stands still', () => {
    expect(firstTouch([0, 0, 0], [0, 0, 0], 5)).toEqual({ out: [0, 1, 0], speed: 0 });
  });
});
