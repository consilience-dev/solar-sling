import { BoxGeometry, Color, Float32BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { softened } from './debris';

describe('the ends of a piece that went soft in the fire', () => {
  const beam = new BoxGeometry(0.4, 0.4, 6).toNonIndexed();
  const tone = new Color(0.5, 0.5, 0.5);
  const count = beam.getAttribute('position').count;
  beam.setAttribute(
    'color',
    new Float32BufferAttribute(Array.from({ length: count }, () => tone.toArray()).flat(), 3),
  );
  const soft = softened(beam, makeRng(3));
  const at = soft.getAttribute('position');
  const corners = Array.from({ length: at.count }, (_, i) => [at.getX(i), at.getY(i), at.getZ(i)]);

  it('are bent off the line, while the middle stays where it was', () => {
    const off = (z0: number, z1: number) =>
      Math.max(
        ...corners
          .filter(([, , z]) => Math.abs(z!) >= z0 && Math.abs(z!) < z1)
          .map(([x, y]) => Math.hypot(x!, y!)),
      );
    expect(off(0, 1.2)).toBeCloseTo(Math.hypot(0.2, 0.2), 5);
    expect(off(1.8, 9)).toBeGreaterThan(0.6);
  });
  it('have a place for every corner, and grow by no more than their own width', () => {
    expect(corners.flat().every(Number.isFinite)).toBe(true);
    expect(Math.max(...corners.map(([, , z]) => Math.abs(z!)))).toBeLessThan(3 + 0.4);
    expect(soft.getAttribute('aFar').count).toBe(at.count);
  });
});
