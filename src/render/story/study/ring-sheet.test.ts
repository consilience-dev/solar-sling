import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derive, makeRng } from '@/core/prng';
import { KIND } from './look';
import type { Place } from './ring-kit';
import { sheet, sweep } from './ring-sheet';
import { Skin } from './shell';

/** A flat strip, two faces wide, 8 units each: `u` along x, `v` across along y. */
const flat: Place = (u, v, h) => new Vector3(u, v * 8, h);
/** The same, seen in a mirror. */
const mirrored: Place = (u, v, h) => new Vector3(-u, v * 8, h);

/** The area of what looks up and what looks down, and the highest place, of all faces that lie flat. */
function lies(to: Skin) {
  const g = to.done();
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  let [up, down, wrong] = [0, 0, 0];
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
    const face = b!.sub(a!).cross(c!.sub(a!));
    if (face.length() < 1e-6) continue;
    const normal = new Vector3().fromBufferAttribute(n, i);
    if (face.dot(normal) < 0) wrong++;
    if (Math.abs(face.z) < face.length() * 0.9) continue;
    if (face.z > 0) up += face.length() / 2;
    else down += face.length() / 2;
  }
  return { up, down, wrong };
}

describe('long armour', () => {
  for (const [name, place] of [
    ['a surface', flat],
    ['a mirrored one', mirrored],
  ] as const) {
    it(`looks outward on ${name}, and its light and its faces agree`, () => {
      const to = new Skin();
      sheet(to, place, {
        along: [0, 60],
        ...{ low: () => 0, top: () => 2, high: () => 1, deep: () => 2, scale: 1 },
        look: { lot: 0, kind: KIND.ceramic, tone: 1 },
      });
      const { up, down, wrong } = lies(to);
      expect(up).toBeGreaterThan(60 * 16 * 0.85);
      expect(down).toBe(0);
      expect(wrong).toBe(0);
    });
    for (const isBack of [false, true])
      it(`leaves no hole between its sheets on ${name}, with lips that climb ${isBack ? 'back' : 'on'}`, () => {
        const to = new Skin();
        const along = [0, 300] as const;
        sweep(
          to,
          place,
          { along, wide: [0, 2], every: [50, 70], slant: 90, isBack, base: 1, deep: 4, scale: 1 },
          makeRng(derive(0, 'sheet-test')),
        );
        const p = to.done().getAttribute('position');
        const tri = Array.from({ length: p.count / 3 }, (_, i) =>
          [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i * 3 + k)),
        );
        const side = place === flat ? 1 : -1;
        // Straight down on it, at places all over it: there is always armour, above the ground.
        for (let x = 3; x < 297; x += 7.3)
          for (let y = 1.3; y < 15; y += 2.1) {
            const isIn = tri.some(([a, b, c]) => {
              const s = [
                [a!, b!],
                [b!, c!],
                [c!, a!],
              ].map(([q, r]) => (r!.x - q!.x) * (y - q!.y) - (r!.y - q!.y) * (side * x - q!.x));
              return (
                Math.max(a!.z, b!.z, c!.z) > 0.5 && (s.every((v) => v > 0) || s.every((v) => v < 0))
              );
            });
            if (!isIn) throw new Error(`a hole at ${x}, ${y}`);
          }
      });
  }
});
