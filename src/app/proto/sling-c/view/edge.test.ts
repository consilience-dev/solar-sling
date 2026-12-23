import { expect, it } from 'vitest';
import { edgeMarks, edgePlace, GATE } from './edge';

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

it('puts one mark, and so one word, where the gate and a world are the same way', () => {
  const bodies = [
    { x: 400, y: 5 },
    { x: -400, y: 0 },
  ] as never;
  const marks = edgeMarks({ ...f, bodies }, { marked: [0, 1], gateMark: { x: 410, y: 0 } });
  expect(marks.map((m) => m.id)).toEqual([GATE, 1]);
});
