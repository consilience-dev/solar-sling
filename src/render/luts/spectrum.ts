import type { DataTexture } from 'three';
import { cieXYZ, type RGB, VISIBLE_MAX_NM, VISIBLE_MIN_NM, xyzToLinearSRGB } from './cmf';
import { makeLUT } from './texture';

/** Layout of the spectrum LUT. relativity.glsl repeats these numbers and a test compares them. */
export const SPECTRUM_LUT = { size: 256, minNm: 300, maxNm: 800 } as const;

/** Linear sRGB of a monochromatic line of unit power. Black outside 380 to 780 nm. */
export function wavelengthLinearRGB(nm: number): RGB {
  if (nm < VISIBLE_MIN_NM || nm > VISIBLE_MAX_NM) return [0, 0, 0];
  return xyzToLinearSRGB(cieXYZ(nm));
}

/** 256 x 1, linear in wavelength. Alpha is unused and set to 1. */
export function makeSpectrumLUT(): DataTexture {
  const { size, minNm, maxNm } = SPECTRUM_LUT;
  return makeLUT(size, (i) => [
    ...wavelengthLinearRGB(minNm + ((maxNm - minNm) * i) / (size - 1)),
    1,
  ]);
}
