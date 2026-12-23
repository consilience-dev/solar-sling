import { describe, expect, it } from 'vitest';
import { derive, hashString, makeRng } from './prng';

const take = (seed: number, n: number) => {
  const rng = makeRng(seed);
  return Array.from({ length: n }, () => rng.float());
};

describe('prng', () => {
  it('repeats for the same seed and differs for others', () => {
    expect(take(42, 50)).toEqual(take(42, 50));
    expect(take(42, 5)).not.toEqual(take(43, 5));
  });

  it('derives stable, distinct sub-streams', () => {
    expect(derive(7, 'system', 3)).toBe(derive(7, 'system', 3));
    const seeds = [
      derive(7),
      derive(7, 'galaxy'),
      derive(7, 'system', 3),
      derive(7, 'system', 4),
      derive(7, 'system', '3'),
      derive(7, 'system3'),
      derive(8, 'system', 3),
    ];
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  it('is uniform, and normal has the requested moments', () => {
    const rng = makeRng(1);
    const n = 100_000;
    let u = 0;
    let sum = 0;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      u += rng.float();
      const x = rng.normal(3, 2);
      sum += x;
      sq += (x - 3) ** 2;
    }
    expect(u / n).toBeCloseTo(0.5, 2);
    expect(sum / n).toBeCloseTo(3, 1);
    expect(Math.sqrt(sq / n)).toBeCloseTo(2, 1);
  });

  it('int covers both ends and pick rejects empty arrays', () => {
    const rng = makeRng(5);
    const seen = new Set(Array.from({ length: 500 }, () => rng.int(-1, 2)));
    expect([...seen].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2]);
    expect(() => rng.pick([])).toThrow();
  });

  it('weighted follows the weights and never picks a zero weight', () => {
    const rng = makeRng(9);
    const counts = [0, 0, 0];
    for (let i = 0; i < 40_000; i++) counts[rng.weighted([1, 0, 3])]!++;
    expect(counts[1]).toBe(0);
    expect(counts[2]! / 40_000).toBeCloseTo(0.75, 1);
    expect(() => rng.weighted([0, 0])).toThrow();
  });

  it('shuffles in place, keeping every item', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(makeRng(3).shuffle(items)).toBe(items);
    expect(items).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...items].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('fork is independent of the parent position and does not advance it', () => {
    const a = makeRng(11);
    const b = makeRng(11);
    const early = a.fork('x').float();
    expect(a.float()).toBe(b.float());
    expect(a.fork('x').float()).toBe(early);
    expect(a.fork('y').float()).not.toBe(early);
  });

  it('hashString is FNV-1a', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
  });
});
