import { type DataTexture, type Matrix3, Vector3 } from 'three';
import type { Vec3 } from '@/contracts/math';
import { BLACKBODY_LUT, makeBlackbodyLUT } from '../luts/blackbody';
import type { RGB } from '../luts/cmf';
import { makeSpectrumLUT, SPECTRUM_LUT } from '../luts/spectrum';
import { sampleLUT } from '../luts/texture';
import { RGB_NM, shiftNormalisation } from './shiftMatrix';

/** Same as REL_MAX_GAIN in relativity.glsl. */
export const MAX_GAIN = 4096;

/** Same as REL_SURFACE_FADE_NM and REL_MIN_CHROMA in relativity.glsl. */
export const SURFACE = { fadeNm: 120, minChroma: 0.02 } as const;

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const scale = (c: RGB, s: number): RGB => [c[0] * s, c[1] * s, c[2] * s];

/**
 * relativity.glsl in TypeScript, function by function and with the same names, for one observer.
 * Tests check it against the physics, and the `rel-doppler-chart` shot checks the GPU against it.
 */
export class RelativityReference {
  readonly gamma: number;
  private readonly blackbody: DataTexture = makeBlackbodyLUT();
  private readonly spectrum: DataTexture = makeSpectrumLUT();
  private readonly shiftNorm: Matrix3 = shiftNormalisation(this.spectrum);

  constructor(
    /** Unit vector. */
    readonly dir: Vec3,
    readonly beta: number,
    readonly beam: number,
  ) {
    this.gamma = 1 / Math.sqrt(1 - beta * beta);
  }

  private boostDir(d: Vec3, beta: number): Vec3 {
    const n = this.dir;
    const along = dot(d, n);
    const k = along + beta - along / this.gamma;
    const v = {
      x: k * n.x + d.x / this.gamma,
      y: k * n.y + d.y / this.gamma,
      z: k * n.z + d.z / this.gamma,
    };
    const len = Math.sqrt(dot(v, v));
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  }

  relAberrate(dRest: Vec3): Vec3 {
    return this.boostDir(dRest, this.beta);
  }

  relUnaberrate(dApparent: Vec3): Vec3 {
    return this.boostDir(dApparent, -this.beta);
  }

  relDoppler(dRest: Vec3): number {
    return this.gamma * (1 + this.beta * dot(dRest, this.dir));
  }

  relDopplerApparent(dApparent: Vec3): number {
    return 1 / (this.gamma * (1 - this.beta * dot(dApparent, this.dir)));
  }

  private blackbodyTexel(tempK: number): { rgb: RGB; logV: number } {
    const { minK, maxK } = BLACKBODY_LUT;
    const [r, g, b, a] = sampleLUT(this.blackbody, Math.log(tempK / minK) / Math.log(maxK / minK));
    return { rgb: [r, g, b], logV: a };
  }

  relSpectrum(nm: number): RGB {
    const { minNm, maxNm } = SPECTRUM_LUT;
    const [r, g, b] = sampleLUT(this.spectrum, (nm - minNm) / (maxNm - minNm));
    return [r, g, b];
  }

  private blackbodyGain(seenLog: number, tempK: number): number {
    return 10 ** (this.beam * (seenLog - this.blackbodyTexel(tempK).logV));
  }

  relBlackbody(tempK: number, D: number): RGB {
    const seen = this.blackbodyTexel(D * tempK);
    return scale(seen.rgb, Math.min(this.blackbodyGain(seen.logV, tempK), MAX_GAIN));
  }

  relBlackbodyPoint(tempK: number, D: number): RGB {
    const seen = this.blackbodyTexel(D * tempK);
    const gain = this.blackbodyGain(seen.logV, tempK) * D ** (-2 * this.beam);
    return scale(seen.rgb, Math.min(gain, MAX_GAIN));
  }

  relLine(lambdaNm: number, D: number): RGB {
    return scale(this.relSpectrum(lambdaNm / D), D ** (4 * this.beam));
  }

  relShiftRGB(rgb: RGB, D: number): RGB {
    const seen = new Vector3();
    RGB_NM.forEach((nm, i) => {
      seen.addScaledVector(new Vector3(...this.relSpectrum(nm / D)), rgb[i]!);
    });
    seen.applyMatrix3(this.shiftNorm).max(new Vector3());
    return scale([seen.x, seen.y, seen.z], D ** (3 * this.beam));
  }

  relReflectance(rgb: RGB, nm: number): number {
    const [red, green, blue] = RGB_NM;
    let s = mix(rgb[2], rgb[1], clamp01((nm - blue) / (green - blue)));
    s = mix(s, rgb[0], clamp01((nm - green) / (red - green)));
    const t = clamp01(Math.max(blue - nm, nm - red) / SURFACE.fadeNm);
    return mix(s, (rgb[0] + rgb[1] + rgb[2]) / 3, t * t * (3 - 2 * t));
  }

  relSurface(rgb: RGB, lightK: number, D: number): RGB {
    const light = this.relBlackbody(lightK, D);
    const atRest = this.blackbodyTexel(lightK).rgb;
    const c = RGB_NM.map(
      (nm, i) =>
        (this.relReflectance(rgb, nm * D) * light[i]!) / Math.max(atRest[i]!, SURFACE.minChroma),
    ) as RGB;
    return scale(c, Math.min(1, MAX_GAIN / Math.max(...c, 1)));
  }
}
