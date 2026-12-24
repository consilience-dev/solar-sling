import { expect, it } from 'vitest';
import { dot, onDots, SUN, type Vec } from './place';

it('moves the picture of the shadows by whole dots, and by no more than one', () => {
  const wide = 0.127;
  const flat = Math.hypot(SUN[0], SUN[2]);
  const right: Vec = [SUN[2] / flat, 0, -SUN[0] / flat];
  for (let i = 0; i < 20; i++) {
    const place: Vec = [1700 - 1.37 * i, 14 + 0.21 * i, -1020 + 0.83 * i];
    const moved = onDots(place, SUN, wide);
    expect(Math.hypot(...moved.map((v, k) => v - place[k]!))).toBeLessThan(wide);
    const along = dot(moved, right) / wide;
    expect(Math.abs(along - Math.round(along))).toBeLessThan(1e-6);
  }
});
