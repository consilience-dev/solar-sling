import { describe, expect, it } from 'vitest';
import * as core from './index';

describe('units', () => {
  const { bearingToVec, vecToBearing, shipYears, galaxyYears, formatBeta, v2 } = core;

  it('measures bearings from +y toward +x', () => {
    expect(bearingToVec(0, v2())).toEqual({ x: 0, y: 1 });
    expect(bearingToVec(Math.PI / 2, v2()).x).toBeCloseTo(1, 14);
    for (const b of [-3, -1, 0, 0.5, 3]) {
      const v = bearingToVec(b, v2());
      expect(vecToBearing(5 * v.x, 5 * v.y)).toBeCloseTo(b, 13);
    }
  });

  it('runs the ship clock slower than the galaxy clock by gamma', () => {
    expect(galaxyYears(100, 2)).toBeCloseTo(100 / Math.tanh(2), 10);
    expect(galaxyYears(100, 2) / shipYears(100, 2)).toBeCloseTo(Math.cosh(2), 12);
    expect(shipYears(100, 0)).toBe(Infinity);
  });

  it('formats speed without ever claiming light speed', () => {
    expect(formatBeta(0)).toBe('0.0000 c');
    expect(formatBeta(0.995)).toBe('0.9950 c');
    expect(formatBeta(0.9999)).toBe('0.9999 c');
    expect(formatBeta(0.99996)).toBe('0.99996 c');
    expect(formatBeta(0.9999996)).toBe('0.9999996 c');
    expect(formatBeta(1)).toBe('0.999999999999 c');
  });
});

describe('vec', () => {
  const { v2, v3 } = core;

  it('returns `out` when given, which may alias an input', () => {
    const a = v2(1, 2);
    expect(core.add2(a, v2(3, 4), a)).toBe(a);
    expect(a).toEqual({ x: 4, y: 6 });
    core.rot2(a, Math.PI / 2, a);
    expect(a.x).toBeCloseTo(-6, 13);
    expect(a.y).toBeCloseTo(4, 13);
    const b = v3(1, 0, 0);
    expect(core.cross3(b, v3(0, 1, 0), b)).toEqual({ x: 0, y: 0, z: 1 });
  });

  it('does the usual arithmetic', () => {
    expect(core.sub2(v2(1, 2), v2(3, 5))).toEqual({ x: -2, y: -3 });
    expect(core.cross2(v2(1, 0), v2(0, 1))).toBe(1);
    expect(core.dist2(v2(1, 1), v2(4, 5))).toBe(5);
    expect(core.lerp2(v2(0, 2), v2(4, 4), 0.25)).toEqual({ x: 1, y: 2.5 });
    expect(core.norm2(v2(3, 4))).toEqual({ x: 0.6000000000000001, y: 0.8 });
    expect(core.norm2(v2())).toEqual({ x: 0, y: 0 });
    expect(core.add3(v3(1, 2, 3), v3(1, 1, 1))).toEqual({ x: 2, y: 3, z: 4 });
    expect(core.sub3(v3(1, 2, 3), v3(1, 1, 1))).toEqual({ x: 0, y: 1, z: 2 });
    expect(core.dist3(v3(1, 2, 3), v3(3, 4, 4))).toBe(3);
    expect(core.lerp3(v3(), v3(2, 4, 6), 0.5)).toEqual({ x: 1, y: 2, z: 3 });
    expect(core.norm3(v3(0, 0, 9))).toEqual({ x: 0, y: 0, z: 1 });
  });
});
