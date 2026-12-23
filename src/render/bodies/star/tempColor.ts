import { Color } from 'three';

/**
 * Blackbody colour on the CPU. Local stand-in for R2's `blackbodyLinearRGB`; replace the first
 * function with that import once src/render/luts lands. `starTint` is art direction and stays.
 */

const TUNING = {
  lambdaMinNm: 380,
  lambdaMaxNm: 780,
  lambdaStepNm: 5,
  /** Second radiation constant hc/k, nm K. */
  c2: 1.438777e7,
  /**
   * Painted temperature for a physical one. A true 5,800 K blackbody is nearly white, so the
   * Sun-like range is pulled toward gold and the cool range toward ember red.
   */
  paintedTemp: [
    [1800, 1350],
    [2400, 1650],
    [3200, 2050],
    [3800, 2500],
    [4800, 2900],
    [5800, 3350],
    [6800, 4900],
    [8000, 8200],
    [10000, 12500],
    [20000, 32000],
    [50000, 60000],
  ] as const,
};

const lobe = (x: number, mu: number, s1: number, s2: number) =>
  Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);

/** CIE 1931 2 degree matching functions, multi-lobe fit of Wyman, Sloan and Shirley (2013). */
function cmf(l: number): [number, number, number] {
  return [
    1.056 * lobe(l, 599.8, 37.9, 31.0) +
      0.362 * lobe(l, 442.0, 16.0, 26.7) -
      0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
  ];
}

/** Linear sRGB chromaticity of a blackbody, largest channel 1, out-of-gamut channels clipped to 0. */
export function blackbodyLinearRGB(tempK: number, target = new Color()): Color {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let l = TUNING.lambdaMinNm; l <= TUNING.lambdaMaxNm; l += TUNING.lambdaStepNm) {
    const planck = 1 / ((l / 500) ** 5 * Math.expm1(TUNING.c2 / (l * tempK)));
    const [cx, cy, cz] = cmf(l);
    x += planck * cx;
    y += planck * cy;
    z += planck * cz;
  }
  const r = Math.max(0, 3.2406 * x - 1.5372 * y - 0.4986 * z);
  const g = Math.max(0, -0.9689 * x + 1.8758 * y + 0.0415 * z);
  const b = Math.max(0, 0.0557 * x - 0.204 * y + 1.057 * z);
  const m = Math.max(r, g, b);
  return target.setRGB(r / m, g / m, b / m);
}

function paintedTemperature(tempK: number): number {
  const table = TUNING.paintedTemp;
  const first = table[0];
  if (tempK <= first[0]) return (tempK * first[1]) / first[0];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]!;
    const [x0, y0] = table[i - 1]!;
    if (tempK <= x1) return y0 + ((y1 - y0) * (tempK - x0)) / (x1 - x0);
  }
  return table[table.length - 1]![1];
}

/** The colour the game paints a star of this temperature. */
export const starTint = (tempK: number, target = new Color()): Color =>
  blackbodyLinearRGB(paintedTemperature(tempK), target);
