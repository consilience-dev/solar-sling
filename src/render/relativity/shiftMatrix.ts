import { type DataTexture, Matrix3 } from 'three';
import { SPECTRUM_LUT } from '../luts/spectrum';
import { sampleLUT } from '../luts/texture';

/** Wavelengths that stand for red, green and blue. Same as REL_RGB_NM in relativity.glsl. */
export const RGB_NM = [610, 550, 465] as const;

/**
 * The matrix that turns the LUT colours of the three `RGB_NM` lines back into pure red, green and
 * blue, so that `relShiftRGB` is the identity at D = 1. The LUT never changes, so relativity.glsl
 * holds the result as a constant instead of needing one more uniform in every material.
 */
export function shiftNormalisation(spectrum: DataTexture): Matrix3 {
  const { minNm, maxNm } = SPECTRUM_LUT;
  const [r, g, b] = RGB_NM.map((nm) => sampleLUT(spectrum, (nm - minNm) / (maxNm - minNm)));
  // biome-ignore format: rows of the matrix
  return new Matrix3(
    r![0], g![0], b![0],
    r![1], g![1], b![1],
    r![2], g![2], b![2],
  ).invert();
}
