import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { wayAt } from '../celestial/study/places/gate.place';
import { bend } from './iris';
import { plate, sweep } from './parts';

const ACROSS = [
  [-1, 0],
  [1, 0],
] as const;
const points = (open: number) => {
  const out = new Float32Array(29 * ACROSS.length * 3);
  const free = bend(open, ACROSS, out);
  const all = Array.from({ length: out.length / 3 }, (_, i) => new Vector3().fromArray(out, i * 3));
  return { free, all };
};
const flat = (p: Vector3) => Math.hypot(p.x, p.y);

describe('the blades of the gate', () => {
  it('meet in the middle when shut', () => {
    expect(points(0).free).toBeLessThan(0.01);
  });

  it('leave the whole opening free when open', () => {
    expect(points(1).free).toBeGreaterThan(0.99);
  });

  it('never give back what is free while they open', () => {
    const free = Array.from({ length: 21 }, (_, i) => points(i / 20).free);
    for (const [i, f] of free.entries())
      if (i) expect(f).toBeGreaterThanOrEqual(free[i - 1]! - 0.004);
  });

  it('keep their feet inside the ring', () => {
    for (const open of [0, 0.3, 0.6, 1])
      for (const p of points(open).all) expect(flat(p)).toBeLessThan(1.17);
  });

  it('leave no gap to the next one when shut', () => {
    // Round a circle, the blades together cover more than all of it.
    const { all } = points(0);
    for (const r of [0.2, 0.5, 0.8]) {
      const edge = (k: 0 | 1) => {
        const line = all.filter((_, i) => i % 2 === k);
        const i = line.findIndex((p) => flat(p) < r);
        return Math.atan2(line[i]!.y, line[i]!.x);
      };
      expect(Math.abs(edge(0) - edge(1))).toBeGreaterThan((Math.PI * 2) / 14);
    }
  });
});

describe('the shapes of the gate', () => {
  it.each([
    ['a whole ring', plate([1, 1.1], [-0.05, 0.05], [0, Math.PI * 2])],
    ['a plate', plate([1, 1.1], [0.02, 0.06], [0.3, 0.7])],
    [
      'a plate without bevels',
      sweep(
        [
          [1, 0],
          [1.1, 0],
          [1.1, 0.1],
          [1, 0.1],
        ],
        0,
        0.4,
      ),
    ],
  ])('show their outside: %s', (_, g) => {
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const [a, b, c, m] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < g.index!.count; i += 3) {
      const ids = [0, 1, 2].map((k) => g.index!.getX(i + k)) as [number, number, number];
      a.fromBufferAttribute(p, ids[0]);
      b.fromBufferAttribute(p, ids[1]).sub(a);
      c.fromBufferAttribute(p, ids[2]).sub(a);
      m.fromBufferAttribute(n, ids[0]);
      expect(b.cross(c).dot(m)).toBeGreaterThan(-1e-9);
    }
  });
});

it('the page flies through the middle of the opening', () => {
  const p = new Vector3();
  let was = wayAt(17, p).z;
  for (let t = 17; t < 22; t += 0.02) {
    const { z } = wayAt(t, p);
    if (was < 0 && z >= 0) expect(flat(p)).toBeLessThan(0.5);
    was = z;
  }
  expect(was).toBeGreaterThan(1);
});
