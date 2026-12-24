import { Color, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { airUniforms, sunThrough } from './air';
import { depthNumbers, groundDepth } from './depth';
import { GROUND_LOOKS } from './looks';

describe('one depth for all sizes', () => {
  const near = 0.5;
  const far = 60_000;
  const k = depthNumbers(near, far, new Vector4());
  const other = (w: number) => (far + near) / (far - near) - (2 * far * near) / (far - near) / w;

  it('is the depth of the ship near by, so that ship and ground hide each other', () => {
    for (const w of [1, 13, 80]) expect(groundDepth(w, k)).toBeCloseTo(other(w), 12);
  });

  it('rises without a step to the far side of a star system, in front of the stars', () => {
    let last = groundDepth(0.6, k);
    for (let w = 0.7; w < 2e9; w *= 1.05) {
      const now = groundDepth(w, k);
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    expect(last).toBeLessThan(0.99999);
  });

  it('tells hills apart that lie far away', () => {
    // 24 bits, and two hills 1 km apart at 300 km.
    const steps = ((groundDepth(60_200, k) - groundDepth(60_000, k)) / 2) * 2 ** 24;
    expect(steps).toBeGreaterThan(3);
  });
});

describe('the air of Mars', () => {
  const sun = new Vector3(0, 1, 0);
  const at = (degrees: number) => {
    const air = airUniforms(GROUND_LOOKS.mars!.air, 3.39e6, sun);
    const a = (degrees * Math.PI) / 180;
    air.uAirEye.value.set(Math.cos(a) * 3390, Math.sin(a) * 3390, 0);
    return sunThrough(air, new Color());
  };

  it('lets most of a high sun through, little of a low one, and none by night', () => {
    expect(at(90).g).toBeGreaterThan(0.75);
    expect(at(2).g).toBeLessThan(0.25);
    expect(at(-20).g).toBeLessThan(1e-6);
  });
});
