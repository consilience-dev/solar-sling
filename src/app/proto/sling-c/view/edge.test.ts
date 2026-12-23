import { expect, it } from 'vitest';
import { edgePlace } from './edge';

const f = { view: { x: 10, y: 0, halfWidth: 160, halfHeight: 90 }, px: (n: number) => n / 6 };

it('marks only what is out of the picture, on the way to it and inside the edge', () => {
  expect(edgePlace(f, 100, 40)).toBeNull();
  const at = edgePlace(f, 410, 0)!;
  expect(at.x).toBeCloseTo(160);
  expect(at.angle).toBeCloseTo(0);
  const up = edgePlace(f, 10, 400)!;
  // Under the readout, not behind it.
  expect(up.y).toBeLessThan(55);
  expect(up.x).toBeCloseTo(10);
});
