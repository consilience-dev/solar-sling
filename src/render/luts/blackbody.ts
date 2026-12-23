import type { DataTexture } from 'three';
import { cieXYZ, type RGB, VISIBLE_MAX_NM, VISIBLE_MIN_NM, xyzToLinearSRGB } from './cmf';
import { makeLUT } from './texture';

/** Layout of the blackbody LUT. relativity.glsl repeats these numbers and a test compares them. */
export const BLACKBODY_LUT = { size: 256, minK: 500, maxK: 500_000 } as const;

const TUNING = {
  /** Integration step over the visible band. */
  stepNm: 5,
  /** Temperature whose radiance is defined as 1: the Sun. */
  referenceK: 5800,
};

/** Second radiation constant h c / k in nm K. */
const C2_NM_K = 1.438776877e7;
/** Keeps lambda^-5 near 1 so sums stay in a comfortable range. */
const PIVOT_NM = 560;

/** Colour-matching samples of the visible band, computed once. */
const BAND: ReadonlyArray<{ nm: number; xyz: RGB }> = Array.from(
  { length: (VISIBLE_MAX_NM - VISIBLE_MIN_NM) / TUNING.stepNm + 1 },
  (_, i) => {
    const nm = VISIBLE_MIN_NM + i * TUNING.stepNm;
    return { nm, xyz: cieXYZ(nm) };
  },
);

/** Unnormalised linear sRGB of a blackbody: Planck's law integrated against the CIE functions. */
function integrate(tempK: number): RGB {
  const sum: RGB = [0, 0, 0];
  for (const { nm, xyz } of BAND) {
    const planck = (PIVOT_NM / nm) ** 5 / Math.expm1(C2_NM_K / (nm * tempK));
    for (let c = 0; c < 3; c++) sum[c]! += planck * xyz[c]!;
  }
  return xyzToLinearSRGB(sum);
}

const REFERENCE = Math.max(...integrate(TUNING.referenceK));

/** Chromaticity of a blackbody in linear sRGB, scaled so the largest channel is 1. */
export function blackbodyLinearRGB(tempK: number): RGB {
  const rgb = integrate(tempK);
  const max = Math.max(...rgb);
  return rgb.map((c) => c / max) as RGB;
}

/**
 * Radiance in the visible band relative to 5,800 K. It is the scale that belongs to
 * `blackbodyLinearRGB`: the product of the two is the true linear sRGB of the spectrum.
 */
export const visibleRadiance = (tempK: number): number => Math.max(...integrate(tempK)) / REFERENCE;

/** 256 x 1, log-spaced in temperature. rgb = chromaticity, a = log10 of the visible radiance. */
export function makeBlackbodyLUT(): DataTexture {
  const { size, minK, maxK } = BLACKBODY_LUT;
  return makeLUT(size, (i) => {
    const tempK = minK * (maxK / minK) ** (i / (size - 1));
    return [...blackbodyLinearRGB(tempK), Math.log10(visibleRadiance(tempK))];
  });
}
