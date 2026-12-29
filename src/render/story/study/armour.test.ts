import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { crust, DECK, Faces, rib } from './armour';

describe('crust', () => {
  it('sets every upper house on a lower one', () => {
    const ribs = [0, 90].map((z) => rib(z, [0.5, 1], [1, 0.5, -0.5], [0.5, -1]));
    const slabs: { foot: number; x: number[]; z: number[]; top: number }[] = [];
    // Keeps each house as its footprint, how high it starts and how high it ends.
    class Seen extends Faces {
      override slab(...[q, , thick]: Parameters<Faces['slab']>): void {
        const foot = q[0]!.y;
        slabs.push({ foot, x: q.map((p) => p.x), z: q.map((p) => p.z), top: foot + thick });
      }
    }
    // A narrow deck and large houses, so that many find no room. It is long, as each place holds only one house.
    crust(ribs, [0, 1], DECK, { many: 30, size: 0.4, lift: 0 }, makeRng(7), new Seen(false));
    const upper = slabs.filter((s) => s.foot > 1.0001);
    expect(upper.length).toBeGreaterThan(5);
    for (const s of upper) {
      const under = slabs.some(
        (o) =>
          Math.abs(o.top - s.foot) < 1e-6 &&
          Math.min(...o.x) <= Math.min(...s.x) + 1e-6 &&
          Math.max(...o.x) >= Math.max(...s.x) - 1e-6 &&
          Math.min(...o.z) <= Math.min(...s.z) + 1e-6 &&
          Math.max(...o.z) >= Math.max(...s.z) - 1e-6,
      );
      expect(under).toBe(true);
    }
  });
});
