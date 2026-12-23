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

  // The integers were cross-checked against an independent Python implementation of
  // splitmix32 + sfc32. Changing them changes every seed a player has ever shared.
  it('reproduces the golden sequences', () => {
    const rng = makeRng(42);
    expect(Array.from({ length: 6 }, () => rng.u32())).toEqual([
      3730666837, 1786513705, 1450338100, 2191736338, 3785014133, 2792630042,
    ]);
    expect([rng.normal(), rng.normal(), rng.normal()]).toEqual([
      0.7316109248610051, -1.1089976090346387, 2.1341511378863953,
    ]);
    expect(derive(7, 'galaxy')).toBe(1883238874);
    expect(derive(7, 'system', 3)).toBe(4270912420);
    expect(makeRng(42).fork('x').u32()).toBe(974843856);
    expect(makeRng(42).fork(1).u32()).toBe(1673901329);
  });

  /** Chi-square statistic of 100,000 draws of a cell index in [0, cells). */
  function chiSquare(cells: number, draw: () => number): number {
    const n = 100_000;
    const counts = new Array<number>(cells).fill(0);
    for (let i = 0; i < n; i++) counts[draw()]!++;
    const want = n / cells;
    return counts.reduce((sum, c) => sum + (c - want) ** 2 / want, 0);
  }
  // 99.9% quantile of chi-square with 99 degrees of freedom. Seeds are fixed, so this never flakes.
  const CHI_99 = 148.2;

  it('passes a chi-square uniformity test, for floats and for the first draw of nearby seeds', () => {
    const rng = makeRng(2024);
    expect(chiSquare(100, () => Math.floor(rng.float() * 100))).toBeLessThan(CHI_99);
    expect(chiSquare(100, () => rng.int(0, 99))).toBeLessThan(CHI_99);
    let seed = 0;
    expect(chiSquare(100, () => makeRng(seed++).int(0, 99))).toBeLessThan(CHI_99);
  });

  it('gives forks that are uncorrelated with the parent and with each other', () => {
    const parent = makeRng(77);
    const pairs = [
      [parent, parent.fork('a')],
      [parent.fork('a'), parent.fork('b')],
      [parent.fork(1), parent.fork(2)],
    ] as const;
    for (const [p, q] of pairs) {
      // The joint cell of two independent streams is uniform on a 10 x 10 grid.
      expect(chiSquare(100, () => p.int(0, 9) * 10 + q.int(0, 9))).toBeLessThan(CHI_99);
    }
  });
});
