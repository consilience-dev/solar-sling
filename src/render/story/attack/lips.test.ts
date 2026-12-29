import { BufferGeometry, Float32BufferAttribute, type Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { heights } from './lips';
import { BEAM_WAY, CUT, CUT_FACE, CUT_RUN } from './script';

const RISES = -CUT.to.clone().sub(CUT.from).dot(BEAM_WAY);
/** A hull corner: how far along the cut (0 to 1), how far beside it, and how high it stands. */
const corner = (u: number, off: number, high: number): Vector3 =>
  CUT.from
    .clone()
    .addScaledVector(CUT_RUN, u / CUT_RUN.lengthSq())
    .addScaledVector(CUT_FACE, off)
    .addScaledVector(BEAM_WAY, -(high + u * RISES));

const hull = (high: (u: number, off: number) => number): BufferGeometry => {
  const p: number[] = [];
  for (let u = 0.01; u < 1; u += 0.02)
    for (const off of [-2, -1, -0.2, 0.2, 1, 2]) {
      const at = corner(u, off, 0);
      // The three ways need not be square to each other: ask the place itself how high it is.
      const d = at.clone().sub(CUT.from);
      const along = d.dot(CUT_RUN);
      const now = -d.dot(BEAM_WAY) - along * RISES;
      at.addScaledVector(BEAM_WAY, now - high(u, off));
      p.push(...at.toArray());
    }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3));
};

describe('the molten lip lies on the hull', () => {
  it('reads how high the hull stands beside the cut, and has a height for every place', () => {
    const found = heights([hull(() => 0.2)]);
    expect(found.every(Number.isFinite)).toBe(true);
    const read = Array.from(found).filter((h) => h !== 0);
    expect(read.length).toBeGreaterThan(found.length / 3);
    for (const h of read) expect(h).toBeCloseTo(0.2, 1);
  });

  it('leaves out what stands far above or below the hull there', () => {
    expect(Array.from(heights([hull(() => 3)])).every((h) => h === 0)).toBe(true);
  });
});
