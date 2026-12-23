import { Camera, Scene } from 'three';
import type { ShotDef } from '../core/types';
import { backgroundPlate } from './plate';

/**
 * Left to right: light just below the half-float limit (white, normal halo), an infinite spot and a NaN spot.
 * The last two must not spread. SwiftShader stores infinity as NaN, so here both come out dark.
 */
const shot: ShotDef = {
  id: 'post-extremes',
  expect: { minLuma: 0.01, maxLuma: 0.3, minCoverage: 0.95, maxClipped: 0.02 },
  setup({ ctx, present, width, height }) {
    const scene = new Scene();
    scene.add(
      backgroundPlate(
        ctx,
        `uniform float uZero;
        void main() {
          vec2 p = (vUv - 0.5) * vec2(16.0, 9.0);
          vec3 c = vec3(0.02, 0.012, 0.06);
          if (length(p - vec2(-4.0, 0.0)) < 0.3) c = vec3(6.0e4);
          if (length(p) < 0.3) c = vec3(1.0, 0.6, 0.3) / uZero;
          if (length(p - vec2(4.0, 0.0)) < 0.3) c = vec3(uZero / uZero);
          outColor = vec4(c, 1.0);
        }`,
        { uZero: { value: 0 } },
      ),
    );
    present(scene, new Camera());
    const gl = ctx.renderer.getContext();
    const pixel = new Uint8Array(4);
    const level = (x: number, y: number) => {
      gl.readPixels(
        Math.floor(x * width),
        Math.floor(y * height),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
      return Math.max(pixel[0]!, pixel[1]!, pixel[2]!);
    };
    const core = level(0.25, 0.5);
    const corner = level(0.98, 0.95);
    if (core < 240) throw new Error(`extreme light came out dark: ${core}`);
    const between = level(0.625, 0.5);
    if (between > 90 || between === 0) throw new Error(`a broken pixel spread nearby: ${between}`);
    if (corner > 90 || corner === 0)
      throw new Error(`a broken pixel spread to the corner: ${corner}`);
  },
};
export default shot;
