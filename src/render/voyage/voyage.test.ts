import { Color, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { airUniforms, sunThrough } from './air';
import { depthNumbers, groundDepth } from './depth';
import { GROUND_LOOKS } from './looks';
import { Relief, slopesOf } from './relief';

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
    // The air holds half the dust that it did at first, so this is set by the high sun and not by a number.
    expect(at(2).g).toBeLessThan(0.35 * at(90).g);
    expect(at(-20).g).toBeLessThan(1e-6);
  });
});

describe('the measured slopes that the points of a piece leave out', () => {
  const radius = 3.39e6;
  // A plain that climbs 10 m on every step to the east, 20 m on every step to the north.
  const [columns, rows, step] = [40, 30, 0.01];
  const heights = Int16Array.from(
    { length: columns * rows },
    (_, n) => 10 * (n % columns) - 20 * Math.floor(n / columns),
  );
  const map = { west: -75, north: -11, step, columns, rows, heights, unit: 1 };

  it('are kept as slopes to the east and to the north, in metres for each metre', () => {
    const bytes = slopesOf(map, radius, 0.9);
    const wide = (step / 180) * Math.PI * radius;
    const n = 2 * (12 * columns + 20);
    const read = (b: number) => (b / 255 - 0.5) * 1.8;
    expect(read(bytes[n]!)).toBeCloseTo(10 / wide / Math.cos((11.12 / 180) * Math.PI), 1.8);
    expect(read(bytes[n + 1]!)).toBeCloseTo(20 / wide, 1.8);
  });

  it('are found where the ground is', () => {
    const relief = new Relief([map], radius);
    const [longitude, latitude] = [-74.8, -11.12].map((d) => (d / 180) * Math.PI) as [
      number,
      number,
    ];
    const flat = Math.cos(latitude) * radius;
    const spot = relief.spotOf([
      Math.sin(longitude) * flat,
      Math.sin(latitude) * radius,
      Math.cos(longitude) * flat,
    ]);
    expect(spot.at[0]!.x * columns).toBeCloseTo(20.5, 3);
    expect(spot.at[0]!.y * rows).toBeCloseTo(12.5, 3);
    expect(spot.east.x).toBeCloseTo(Math.cos(longitude), 9);
    relief.dispose();
  });
});
