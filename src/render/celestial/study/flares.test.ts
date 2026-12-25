import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { stand } from './flares';

const eye = new Vector3(0, 0, 1.6);
const look = new Vector3(0, 0.8, -1.2).normalize();
const all = Array.from({ length: 400 }, (_, i) => stand(i % 20, Math.floor(i / 20), eye, look));
const outOf = (i: number) => new Vector3().fromArray(all[i]!.elements, 3);

test('a flare stands upright on the star, and is never seen as in a mirror', () => {
  for (const turn of all) expect(turn.determinant()).toBeCloseTo(1, 5);
});

test('many rise at the edge that the camera looks at, where they are seen against the sky', () => {
  const edge = Math.acos(1 / eye.length());
  const near = all.filter((_, i) => {
    const out = outOf(i);
    return Math.abs(out.angleTo(eye) - edge) < 0.2 && out.y > 0.5;
  });
  expect(near.length / all.length).toBeGreaterThan(0.25);
});

test('a place has another flare in its next life', () => {
  expect(stand(3, 1, eye, look).equals(stand(3, 2, eye, look))).toBe(false);
  expect(stand(3, 1, eye, look).equals(stand(3, 1, eye, look))).toBe(true);
});
