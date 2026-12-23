import { describe, expect, it } from 'vitest';
import { makeRng } from '@/core/prng';
import { plateGeometry } from './wreck';

describe('a piece of hull', () => {
  const plate = plateGeometry(makeRng(3));
  const normal = plate.getAttribute('normal');
  const position = plate.getAttribute('position');

  it('has unit normals and an index that stays inside the vertices', () => {
    for (let i = 0; i < normal.count; i++)
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 5);
    for (const i of plate.index!.array) expect(i).toBeLessThan(position.count);
  });

  it('is bent, not flat', () => {
    plate.computeBoundingBox();
    const { min, max } = plate.boundingBox!;
    expect(max.y - min.y).toBeGreaterThan(0.2);
  });
});
