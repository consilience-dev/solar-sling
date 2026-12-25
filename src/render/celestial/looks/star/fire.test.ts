import { type Matrix4, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { boxOf, paintOf } from './fire';

const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 1000);
camera.updateProjectionMatrix();

test('the part of the picture that a star is drawn in holds every point of its edge', () => {
  const box = new Vector4();
  for (const at of [new Vector3(0, 0, -10), new Vector3(6, 2, -9), new Vector3(-4, -3, -5)]) {
    boxOf(at, 2, camera.projectionMatrix, box);
    for (let i = 0; i < 400; i++) {
      const [a, b] = [i * 2.4, Math.acos(1 - (2 * i) / 400)];
      const p = new Vector3(Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b));
      p.multiplyScalar(2).add(at).applyMatrix4(camera.projectionMatrix);
      const x = Math.max(-1, Math.min(1, p.x));
      const y = Math.max(-1, Math.min(1, p.y));
      expect(x).toBeGreaterThanOrEqual(box.x - 1e-6);
      expect(x).toBeLessThanOrEqual(box.z + 1e-6);
      expect(y).toBeGreaterThanOrEqual(box.y - 1e-6);
      expect(y).toBeLessThanOrEqual(box.w + 1e-6);
    }
  }
});

test('a star round the eye fills the picture, and one behind it is not drawn', () => {
  const p = camera.projectionMatrix as Matrix4;
  expect(boxOf(new Vector3(0, 0, -1), 2, p, new Vector4()).toArray()).toEqual([-1, -1, 1, 1]);
  const behind = boxOf(new Vector3(0, 0, 10), 2, p, new Vector4());
  expect(behind.z <= behind.x || behind.w <= behind.y).toBe(true);
});

test('cool stars are red and hot ones blue, with no jump between', () => {
  for (const [k, isRed] of [
    [2500, true],
    [5800, true],
    [12_000, false],
    [40_000, false],
  ] as const) {
    const { r, b } = paintOf(k).base;
    expect(r > b).toBe(isRed);
  }
  for (let k = 2500; k < 20_000; k += 50) {
    const [a, b] = [paintOf(k).base, paintOf(k + 50).base];
    expect(Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)).toBeLessThan(0.08);
  }
});
