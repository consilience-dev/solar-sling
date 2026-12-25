import {
  AdditiveBlending,
  BufferGeometry,
  type Color,
  Float32BufferAttribute,
  type IUniform,
  Points,
  ShaderMaterial,
  type Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { toFront } from '../../core/sharp';

const TUNING = {
  count: 1500,
  /** They fill a box round the camera that repeats, world units. */
  box: 90,
  /** How large one is, world units, and never larger on the screen than so many pixels. */
  size: 0.11,
  most: 9,
  /** World units a second, outward from the star and to all sides. */
  rise: 1.6,
  sway: 1.1,
};

/**
 * Sparks that a star blows past the ship. Near ones are large and sweep by, far ones are fine and slow: they say how far
 * away the ship is, and how much farther the star.
 */
export function embers(
  tint: Color,
  clock: IUniform<number>,
): {
  points: Points<BufferGeometry, ShaderMaterial>;
  /** `out`: the way from the star to the camera, of length 1. `pixel`: the width of one, as an angle. */
  update(eye: Vector3, out: Vector3, pixel: number): void;
} {
  const rng = makeRng(derive(0, 'embers'));
  const geometry = new BufferGeometry();
  const some = (n: number) => Array.from({ length: n }, () => rng.float());
  geometry.setAttribute('position', new Float32BufferAttribute(some(3 * TUNING.count), 3));
  geometry.setAttribute('aOwn', new Float32BufferAttribute(some(3 * TUNING.count), 3));
  const uniforms = {
    ...{ uClock: clock, uTint: { value: tint }, uPixel: { value: 0.001 } },
    ...{ uEye: { value: null as Vector3 | null }, uOut: { value: null as Vector3 | null } },
  };
  const points = new Points(
    geometry,
    new ShaderMaterial({
      ...{ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms },
      premultipliedAlpha: true,
      defines: {
        BOX: TUNING.box.toFixed(1),
        SIZE: TUNING.size.toFixed(3),
        MOST: TUNING.most.toFixed(1),
        RISE: TUNING.rise.toFixed(2),
        SWAY: TUNING.sway.toFixed(2),
      },
      vertexShader: `attribute vec3 aOwn; uniform float uClock, uPixel; uniform vec3 uEye, uOut; varying float vBright;
        void main() {
          vec3 p = position * BOX + uOut * uClock * RISE * (0.5 + aOwn.x);
          p += SWAY * sin(uClock * (0.3 + 0.5 * aOwn.yzx) + 6.2831853 * aOwn.zxy);
          vec3 off = mod(p - uEye, BOX) - 0.5 * BOX;
          float far = length(off);
          vec4 q = viewMatrix * vec4(uEye + off, 1.0);
          gl_Position = projectionMatrix * q;
          float wide = 2.0 * SIZE * (0.5 + 1.2 * aOwn.y * aOwn.y) / (max(far, 0.1) * uPixel);
          gl_PointSize = clamp(wide, 1.5, MOST);
          // It flickers, comes and goes softly at the ends of the box, and none hangs before the eye.
          float flicker = 0.6 + 0.4 * sin(uClock * (3.0 + 5.0 * aOwn.z) + 40.0 * aOwn.x);
          vBright = flicker * min(1.0, wide * wide) * smoothstep(3.0, 9.0, far) * (1.0 - smoothstep(0.36 * BOX, 0.5 * BOX, far));
        }`,
      fragmentShader: `uniform vec3 uTint; varying float vBright;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(uTint * vBright * pow(max(1.0 - r, 0.0), 1.5), 0.0);
        }`,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 4;
  return {
    points: toFront(points),
    update(eye, out, pixel) {
      uniforms.uEye.value = eye;
      uniforms.uOut.value = out;
      uniforms.uPixel.value = pixel;
    },
  };
}
