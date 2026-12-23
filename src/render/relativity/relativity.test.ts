import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@/contracts/math';
import * as lorentz from '@/core/lorentz';
import { createSharedUniforms } from '../core/context';
import { BLACKBODY_LUT, blackbodyLinearRGB, visibleRadiance } from '../luts/blackbody';
import type { RGB } from '../luts/cmf';
import { makeSpectrumLUT, SPECTRUM_LUT } from '../luts/spectrum';
import glsl from '../shaders/relativity.glsl?raw';
import { MAX_GAIN, RelativityReference, SURFACE } from './reference';
import { RGB_NM, shiftNormalisation } from './shiftMatrix';
import { installRelativityLUTs, setRelativity } from './uniforms';

const FORWARD: Vec3 = { x: 0, y: 0, z: -1 };
const DEG = Math.PI / 180;
/** Unit direction `deg` degrees off the direction of travel. */
const offAxis = (deg: number): Vec3 => ({
  x: Math.sin(deg * DEG),
  y: 0,
  z: -Math.cos(deg * DEG),
});
const angleOf = (d: Vec3) => Math.acos(Math.min(1, Math.max(-1, -d.z))) / DEG;
const exact = (beta: number) => new RelativityReference(FORWARD, beta, 1);
const closeTo = (a: RGB, b: readonly number[], eps: number) =>
  a.forEach((v, i) => {
    expect(Math.abs(v - b[i]!)).toBeLessThanOrEqual(eps);
  });

describe('spec section 5 numbers', () => {
  it('beta 0.995', () => {
    const r = exact(0.995);
    expect(angleOf(r.relAberrate(offAxis(90)))).toBeCloseTo(5.73, 2);
    expect(angleOf(r.relAberrate(offAxis(170)))).toBeCloseTo(59.56, 2);
    expect(r.relDoppler(offAxis(0))).toBeCloseTo(19.97, 1);
    expect(r.relDopplerApparent(offAxis(25.2))).toBeCloseTo(1, 1);
  });
  it('beta 0.99: forward hemisphere inside about 8 degrees, D = 1 near 30', () => {
    const r = exact(0.99);
    expect(angleOf(r.relAberrate(offAxis(90)))).toBeCloseTo(8.11, 2);
    expect(r.relDopplerApparent(offAxis(29.8))).toBeCloseTo(1, 2);
  });
});

describe('agreement with core/lorentz', () => {
  const n = { x: 2 / 7, y: 3 / 7, z: -6 / 7 };
  it.each([0.3, 0.9, 0.995])('beta %f', (beta) => {
    const r = new RelativityReference(n, beta, 1);
    const v = { x: n.x * beta, y: n.y * beta, z: n.z * beta };
    for (let i = 0; i < 50; i++) {
      const z = 1 - (2 * i + 1) / 50;
      const s = Math.sqrt(1 - z * z);
      const d = { x: s * Math.cos(2.4 * i), y: s * Math.sin(2.4 * i), z };
      const mine = r.relAberrate(d);
      const core = lorentz.aberrate(d, v, { x: 0, y: 0, z: 0 });
      const back = r.relUnaberrate(mine);
      for (const k of ['x', 'y', 'z'] as const) {
        expect(mine[k]).toBeCloseTo(core[k], 10);
        expect(back[k]).toBeCloseTo(d[k], 9);
      }
      expect(r.relDoppler(d)).toBeCloseTo(lorentz.doppler(d, v), 9);
      expect(r.relDopplerApparent(mine) / r.relDoppler(d)).toBeCloseTo(1, 9);
    }
  });
});

describe('colour', () => {
  const r = exact(0.9);
  it('sees a blackbody at T as a blackbody at D T', () => {
    const gain = visibleRadiance(9000) / visibleRadiance(4500);
    const seen = r.relBlackbody(4500, 2);
    closeTo(seen.map((c) => c / gain) as RGB, blackbodyLinearRGB(9000), 0.02);
    closeTo(
      r.relBlackbodyPoint(4500, 2),
      seen.map((c) => c / 4),
      1e-9,
    );
  });
  it('raises the gain to the power of the beaming scale', () => {
    const soft = new RelativityReference(FORWARD, 0.9, 0.5);
    const max = (c: RGB) => Math.max(...c);
    expect(max(soft.relBlackbody(4000, 3))).toBeCloseTo(Math.sqrt(max(r.relBlackbody(4000, 3))), 6);
  });
  it('stays inside a half-float target at top speed with exact beaming', () => {
    const fastest = exact(0.9995);
    const D = fastest.relDoppler(FORWARD);
    const brightestSource = 15;
    for (const tempK of [500, 1500, 2400, 3200, 5800, 30000]) {
      for (const c of [
        fastest.relBlackbody(tempK, D),
        fastest.relBlackbodyPoint(tempK, D),
        fastest.relSurface([1, 1, 1], tempK, D),
      ])
        expect(Math.max(...c) * brightestSource).toBeLessThan(65504);
    }
    // The cap applies to the result: a point star's own 1/D^2 comes first.
    expect(Math.max(...fastest.relBlackbodyPoint(3200, D))).toBeLessThan(MAX_GAIN);
  });
  it('moves lines: H-alpha turns green at D = 1.25, infrared and ultraviolet lines appear', () => {
    const [red, green, blue] = r.relLine(656.3, 1.25);
    expect(green).toBeGreaterThan(Math.max(red, blue));
    expect(Math.max(...r.relLine(1875, 1))).toBe(0);
    expect(Math.max(...r.relLine(1875, 3.4))).toBeGreaterThan(1);
    expect(Math.max(...r.relLine(121.6, 1))).toBe(0);
    expect(Math.max(...r.relLine(121.6, 0.22))).toBeGreaterThan(0);
  });
  it('leaves painted colours alone at D = 1', () => {
    for (const c of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0.2, 0.7, 0.4],
    ] as RGB[]) {
      closeTo(r.relShiftRGB(c, 1), c, 1 / 255 / 4);
      closeTo(r.relSurface(c, 5800, 1), c, 1e-9);
      closeTo(r.relSurface(c, 3000, 1), c, 1e-9);
    }
  });
  it('keeps surfaces visible at speeds where three-line colours go black', () => {
    const paint: RGB = [0.6, 0.4, 0.3];
    for (const D of [2, 4.4, 14, 20]) {
      expect(Math.max(...r.relShiftRGB(paint, D))).toBe(0);
      expect(Math.max(...r.relSurface(paint, 5800, D))).toBeGreaterThan(0.3);
    }
  });
  it('shifts a grey surface exactly like the light on it', () => {
    const lit = blackbodyLinearRGB(5800).map((c) => c * 0.5) as RGB;
    const grey = r.relSurface([0.5, 0.5, 0.5], 5800, 1.6);
    const light = r.relBlackbody(5800, 1.6);
    closeTo(
      grey.map((c, i) => c * (lit[i]! / 0.5)) as RGB,
      light.map((c) => c / 2),
      0.01,
    );
  });
});

describe('relativity.glsl constants', () => {
  const numbers = (name: string): number[] => {
    const body = new RegExp(`\\b${name} = ([^;]*);`).exec(glsl)?.[1] ?? '';
    return (body.replace(/\b(vec|mat)\d/g, '').match(/-?\d+\.\d+/g) ?? []).map(Number);
  };
  it('match the lookup textures', () => {
    expect(numbers('REL_LUT_SIZE')).toEqual([BLACKBODY_LUT.size]);
    expect(SPECTRUM_LUT.size).toBe(BLACKBODY_LUT.size);
    expect(numbers('REL_BB_MIN_K')).toEqual([BLACKBODY_LUT.minK]);
    expect(numbers('REL_BB_MAX_K')).toEqual([BLACKBODY_LUT.maxK]);
    expect(numbers('REL_SPEC_MIN_NM')).toEqual([SPECTRUM_LUT.minNm]);
    expect(numbers('REL_SPEC_MAX_NM')).toEqual([SPECTRUM_LUT.maxNm]);
  });
  it('match the reference', () => {
    expect(numbers('REL_RGB_NM')).toEqual([...RGB_NM]);
    expect(numbers('REL_SURFACE_FADE_NM')).toEqual([SURFACE.fadeNm]);
    expect(numbers('REL_MAX_GAIN')).toEqual([MAX_GAIN]);
    expect(numbers('REL_MIN_CHROMA')).toEqual([SURFACE.minChroma]);
    const norm = shiftNormalisation(makeSpectrumLUT()).elements;
    const inShader = numbers('REL_SHIFT_NORM');
    expect(inShader).toHaveLength(9);
    inShader.forEach((v, i) => {
      expect(Math.abs(v - norm[i]!)).toBeLessThan(1e-6);
    });
  });
});

describe('setRelativity', () => {
  it('fills the shared uniforms', () => {
    const shared = createSharedUniforms();
    setRelativity(shared, { x: 0, y: 0.6, z: 0 }, { x: 1, y: 2, z: 3 }, false);
    expect(shared.uRelBetaDir.value.toArray()).toEqual([0, 1, 0]);
    expect(shared.uRelBeta.value).toBeCloseTo(0.6, 12);
    expect(shared.uRelGamma.value).toBeCloseTo(1.25, 12);
    expect(shared.uRelBeam.value).toBe(0.6);
    expect(shared.uRelCamPos.value.toArray()).toEqual([1, 2, 3]);
    setRelativity(shared, { x: 0, y: 0.6, z: 0 }, FORWARD, true);
    expect(shared.uRelBeam.value).toBe(1);
  });
  it('stays finite at rest and at light speed', () => {
    const shared = createSharedUniforms();
    setRelativity(shared, { x: 0, y: 0, z: 0 }, FORWARD, false);
    expect(shared.uRelBeta.value).toBe(0);
    expect(shared.uRelBetaDir.value.length()).toBe(1);
    setRelativity(shared, { x: 1, y: 0, z: 0 }, FORWARD, false);
    expect(shared.uRelBeta.value).toBe(0.9995);
    expect(shared.uRelGamma.value).toBeLessThan(32);
  });
  it('installs both textures', () => {
    const shared = createSharedUniforms();
    installRelativityLUTs(shared);
    expect(shared.uBlackbodyLUT.value).not.toBeNull();
    expect(shared.uSpectrumLUT.value).not.toBeNull();
  });
});
