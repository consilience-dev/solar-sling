/** CIE 1931 2 degree colour-matching functions, and XYZ to linear sRGB with the spec's gamut mapping. */
export type RGB = [number, number, number];

/** One lobe: a Gaussian with different widths on each side. [amplitude, centre nm, sigma below, sigma above] */
type Lobe = readonly [number, number, number, number];

/** Multi-lobe fit of Wyman, Sloan and Shirley, JCGT 2(2), 2013. */
const FIT: Record<'x' | 'y' | 'z', readonly Lobe[]> = {
  x: [
    [1.056, 599.8, 37.9, 31.0],
    [0.362, 442.0, 16.0, 26.7],
    [-0.065, 501.1, 20.4, 26.2],
  ],
  y: [
    [0.821, 568.8, 46.9, 40.5],
    [0.286, 530.9, 16.3, 31.1],
  ],
  z: [
    [1.217, 437.0, 11.8, 36.0],
    [0.681, 459.0, 26.0, 13.8],
  ],
};

export const VISIBLE_MIN_NM = 380;
export const VISIBLE_MAX_NM = 780;

const evaluate = (lobes: readonly Lobe[], nm: number): number =>
  lobes.reduce((sum, [amplitude, centre, below, above]) => {
    const t = (nm - centre) / (nm < centre ? below : above);
    return sum + amplitude * Math.exp(-0.5 * t * t);
  }, 0);

export const cieXYZ = (nm: number): RGB => [
  evaluate(FIT.x, nm),
  evaluate(FIT.y, nm),
  evaluate(FIT.z, nm),
];

/**
 * XYZ to linear sRGB. Colours outside the gamut are mixed toward the grey of the same luminance until
 * the most negative channel reaches zero, which keeps both hue and luminance.
 */
export function xyzToLinearSRGB([x, y, z]: RGB): RGB {
  const rgb: RGB = [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
  const min = Math.min(...rgb);
  if (min >= 0) return rgb;
  const keep = y / (y - min);
  return rgb.map((c) => Math.max(0, y + keep * (c - y))) as RGB;
}
