import { describe, expect, it } from 'vitest';
import { bounces, clears, TUNING } from './damage.js';
import { DARK, dark } from './lit.js';
import { SHOTS } from './shots.js';

type Burst = { t: number; at: [number, number, number] };
const BURSTS = TUNING.bursts as unknown as Burst[];
const { bounce } = TUNING.spark;
/** The set's seconds that 10b shows. */
const CLOCK = (SHOTS as unknown as Record<string, { clock: number[] }>)['10b']?.clock ?? [];

describe('a spark', () => {
  it('never falls through the floor and comes to rest on it', () => {
    for (let s = 0; s < 12; s += 0.01)
      expect(bounces(380, -40, s, { bounce }).y).toBeGreaterThanOrEqual(TUNING.floor);
    expect(bounces(380, -40, 12, { bounce })).toMatchObject({ y: TUNING.floor, hits: 5 });
  });

  it('moves without a jump, also when it touches the floor', () => {
    let last = bounces(172, 60, 0, { bounce }).y;
    expect(last).toBeCloseTo(172);
    for (let s = 0.002; s < 4; s += 0.002) {
      const { y } = bounces(172, 60, s, { bounce });
      expect(Math.abs(y - last)).toBeLessThan(2);
      last = y;
    }
  });

  it('rises less high after each touch', () => {
    const highest = [0, 0, 0, 0, 0, 0];
    for (let s = 0; s < 8; s += 0.002) {
      const { y, hits } = bounces(172, 0, s, { bounce });
      highest[hits] = Math.max(highest[hits] ?? 0, y);
    }
    for (let i = 1; i < highest.length; i++)
      expect(highest[i]).toBeLessThan(highest[i - 1] as number);
  });
});

describe('the first hit', () => {
  it('is seen in 10b: the shot begins just before it and has its sparks', () => {
    const [from = 0, to = 0] = CLOCK;
    expect(from).toBeLessThan(TUNING.struck);
    expect(to).toBeGreaterThan(TUNING.struck);
    expect(BURSTS.some(({ t }) => t > from && t < to)).toBe(true);
  });

  it('puts the lamps out one bay after another, and they all come back', () => {
    const first = (k: number) => {
      for (let s = 0; s < 5; s += 0.001) if (dark(k, s) < 1) return s;
      return Number.POSITIVE_INFINITY;
    };
    expect(first(DARK.from + 4)).toBeGreaterThan(first(DARK.from));
    for (let k = -60; k <= 0; k++) {
      expect(dark(k, -1)).toBe(1);
      expect(dark(k, 5)).toBe(1);
      for (let s = 0; s < 5; s += 0.01) expect(dark(k, s)).toBeGreaterThanOrEqual(0);
    }
  });
});

it('lets no flying sheet of paper cover the lens', () => {
  const page = 30; // cm, its longer side
  for (let far = 1; far < 400; far++) expect((page * clears(far)) / far).toBeLessThan(0.25);
  expect(clears(150)).toBe(1);
});
