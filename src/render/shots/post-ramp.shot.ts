import { Camera, Color, Scene } from 'three';
import { PALETTES } from '../core/palettes';
import type { ShotDef } from '../core/types';
import { analyseRamp } from '../post/ramp';
import { backgroundPlate } from './plate';

const TUNING = {
  /** Fractions of the frame height, from the bottom, of the two grey ramps. */
  dark: [0.03, 0.17],
  full: [0.86, 0.97],
  /** Dithered column averages must resolve at least this many levels per 8-bit step. */
  minStepsPerLevel: 4,
  maxBand: 6,
};

/**
 * Bottom: 0 to 0.03, where banding shows first. Top: 0 to 16. Middle: palette colours at rising exposure,
 * one hue per row, which must stay coloured in the mid-tones and roll off to white without flat patches.
 */
const shot: ShotDef = {
  id: 'post-ramp',
  expect: { minLuma: 0.15, maxLuma: 0.7, minCoverage: 0.9, maxClipped: 0.25 },
  setup({ ctx, present, width, height }) {
    const hues = [
      PALETTES.crimson[2]!,
      PALETTES.amber[2]!,
      PALETTES.emerald[2]!,
      PALETTES.teal[2]!,
      PALETTES.indigo[2]!,
      PALETTES.rose[2]!,
    ].map((c) => {
      const peak = Math.max(c.r, c.g, c.b);
      return new Color(c.r / peak, c.g / peak, c.b / peak);
    });
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        `uniform vec3 uHues[6];
        void main() {
          float x = vUv.x;
          vec3 c = vec3(0.0);
          if (vUv.y < 0.2) c = vec3(0.03 * x);
          else if (vUv.y > 0.83) c = vec3(16.0 * x * x * x);
          else {
            float row = (vUv.y - 0.2) / 0.63 * 6.0;
            c = uHues[int(row)] * 0.02 * exp2(x * 9.6);
          }
          outColor = vec4(c, 1.0);
        }`,
        { uHues: { value: hues } },
      ),
    );
    present(scene, new Camera(), { bloom: 0 });

    const gl = ctx.renderer.getContext();
    for (const [name, [from, to]] of Object.entries({ dark: TUNING.dark, full: TUNING.full })) {
      const y = Math.round(from! * height);
      const h = Math.round((to! - from!) * height);
      const data = new Uint8Array(width * h * 4);
      gl.readPixels(0, y, width, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      const { steps, span, longestBand } = analyseRamp(data, width, h);
      const wanted = Math.min(TUNING.minStepsPerLevel * span, width / 4);
      // White itself is one legitimate band, so the full ramp is judged on its steps only.
      const banded = name === 'dark' && longestBand > TUNING.maxBand;
      if (steps < wanted || banded)
        throw new Error(
          `banding in ${name} ramp: ${steps} steps over ${span}, band ${longestBand}`,
        );
    }
  },
};
export default shot;
