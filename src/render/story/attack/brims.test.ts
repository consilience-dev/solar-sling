import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { brims, DEEPEST, fromEnd, ranBack, TUNING } from './brims';
import { BREAKS } from './script';

const rng = makeRng(7);
const grid = Uint8Array.from({ length: 32 ** 3 }, () => rng.float() * 256);
const [FORE, AFT] = BREAKS;

/** A flat sheet of the hull along the ship, from one place to another. */
function sheet(from: number, to: number, piece: number, kind = 0.5): BufferGeometry {
  const at: number[] = [];
  const step = 0.5;
  // Its middle is where the left side of the ship has its own.
  for (let x = -6.4; x < -2.4; x += step)
    for (let z = from; z < to; z += step) {
      const [a, b] = [x + step, z + step];
      at.push(x, 1, z, a, 1, z, a, 1, b, x, 1, z, a, 1, b, x, 1, b);
    }
  const many = at.length / 3;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('aBit', new Float32BufferAttribute(new Float32Array(many * 4).fill(kind), 4));
  g.setAttribute('aPiece', new Float32BufferAttribute(new Float32Array(many).fill(piece), 1));
  return g;
}

describe('the melted ends', () => {
  it('counts from the end of the part itself: the sides do not break in front', () => {
    expect(fromEnd(FORE - 1, 0)).toBeCloseTo(1);
    expect(fromEnd(AFT + 2, 2)).toBeCloseTo(2);
    expect(fromEnd(0, 1)).toBeCloseTo(-FORE);
    // The left side runs on past the place where the middle breaks.
    expect(fromEnd(FORE, 3)).toBeCloseTo(AFT - FORE);
    expect(fromEnd(AFT + 0.5, 3)).toBeLessThan(0);
  });

  it('lays its rims just where the bays end, and as thick as they should be', () => {
    const g = brims([sheet(AFT - 4, AFT, 3)], grid);
    const [at, out] = [g.getAttribute('position'), g.getAttribute('normal')];
    expect(at.count).toBeGreaterThan(200);
    const p = new Vector3();
    const { thin, more, bead } = TUNING.rim;
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i);
      expect(Math.abs(ranBack(grid, p.x, p.y, p.z) - fromEnd(p.z, 3))).toBeLessThan(0.02);
      const thick = p.fromBufferAttribute(out, i).length();
      expect(thick).toBeGreaterThan(thin - 1e-6);
      expect(thick).toBeLessThan(thin + more + bead + 1e-6);
    }
  });

  it('gives no rim to rooms and frames, nor far from the end', () => {
    const none = (g: BufferGeometry) => brims([g], grid).getAttribute('position').count;
    expect(none(sheet(AFT - 4, AFT, 3, 2.5))).toBe(0);
    expect(none(sheet(AFT - DEEPEST - 4, AFT - DEEPEST - 1, 3))).toBe(0);
  });

  it('leaves nothing afloat: once a place is gone, all nearer the end is gone too', () => {
    for (let x = -4; x < 4; x += 0.37)
      for (let y = -1; y < 2; y += 0.41) {
        let gone = true;
        for (let gap = 0; gap < DEEPEST; gap += 0.05) {
          const isGone = ranBack(grid, x, y, AFT - gap) > gap;
          expect(isGone && !gone).toBe(false);
          gone = isGone;
        }
      }
  });
});
