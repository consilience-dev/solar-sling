import {
  AddEquation,
  type BufferGeometry,
  CatmullRomCurve3,
  type Color,
  CustomBlending,
  Float32BufferAttribute,
  type IUniform,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  ZeroFactor,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';

const TUNING = {
  places: 26,
  threads: 90,
  /** So many of them are wide and faint: the glow of the whole bundle. */
  veils: 14,
  /** Half the way from foot to foot, in radii of the star. */
  size: [0.035, 0.15],
  high: [0.7, 1.9],
  /** How far the threads of one bundle keep apart, in shares of its size. */
  apart: 0.085,
  /** One flare builds up, stands, and breaks loose in so long, s. */
  life: [16, 34],
  along: 34,
};

/**
 * Solar flares: bundles of fine threads that stand on the star from foot to foot. Each builds up out of the surface, with
 * gas running along it, and at last tears off and fades. As on the Sun, it glows before the sky and is dark before the star,
 * which is hotter. All are one draw.
 */
export function flares(
  radius: number,
  bright: number,
  tint: readonly [Color, Color],
  clock: IUniform<number>,
): Mesh<BufferGeometry, ShaderMaterial> {
  const rng = makeRng(derive(0, 'flares'));
  const all: BufferGeometry[] = [];
  for (let place = 0; place < TUNING.places; place++) {
    const out = new Vector3(rng.normal(), rng.normal() * 0.8, rng.normal()).normalize();
    const run = new Vector3(rng.normal(), rng.normal(), rng.normal());
    run.addScaledVector(out, -run.dot(out)).normalize();
    const side = new Vector3().crossVectors(out, run);
    const size = rng.range(TUNING.size[0]!, TUNING.size[1]!);
    const life = rng.range(TUNING.life[0]!, TUNING.life[1]!);
    const start = rng.float();
    const tall = rng.range(TUNING.high[0]!, TUNING.high[1]!);
    const tilt = rng.range(-0.35, 0.35);
    for (let i = 0; i < TUNING.threads; i++) {
      const isVeil = i < TUNING.veils;
      // Shells one inside the other, the outer ones thinner spread.
      const wide = size * (0.45 + 0.55 * rng.float() ** 0.7);
      const high = wide * tall * rng.range(0.9, 1.12);
      const lean = tilt + rng.range(-0.1, 0.1);
      const off = rng.normal() * TUNING.apart * size;
      const shift = rng.normal() * 0.6 * TUNING.apart * size;
      const points = Array.from({ length: 25 }, (_, j) => {
        const t = (j / 24) * Math.PI;
        const lift = Math.sin(t) ** 0.8 * high;
        return (
          out
            .clone()
            .addScaledVector(run, shift + Math.cos(t) * wide * (1 + 0.25 * Math.sin(t)))
            .addScaledVector(side, off * (1 + 1.4 * Math.sin(t)) + lean * lift * 0.5)
            // The feet stay in the surface, which curves away under a wide one.
            .setLength(0.992 + lift)
        );
      });
      const thick = size * (isVeil ? rng.range(0.05, 0.1) : rng.range(0.004, 0.011));
      const g = new TubeGeometry(new CatmullRomCurve3(points), TUNING.along, thick, 4);
      const { count } = g.getAttribute('position');
      const own = [life, start, isVeil ? 0.11 : rng.range(0.3, 1.3), rng.range(0, 90)];
      const values = Array.from({ length: count }, () => own).flat();
      g.setAttribute('aOwn', new Float32BufferAttribute(values, 4));
      g.setAttribute('aThick', new Float32BufferAttribute(new Float32Array(count).fill(thick), 1));
      all.push(g);
    }
  }
  const mesh = new Mesh(
    mergeGeometries(all),
    new ShaderMaterial({
      ...{ transparent: true, depthWrite: false, blending: CustomBlending },
      ...{ blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
      // What covers the stars of the sky stays as it was.
      ...{ blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor },
      uniforms: {
        ...{ uClock: clock, uPixel: { value: 0.001 } },
        ...{ uK: { value: bright }, uA: { value: tint[0] }, uB: { value: tint[1] } },
      },
      vertexShader: `attribute vec4 aOwn; attribute float aThick; uniform float uClock, uPixel; varying float vThin; varying vec2 vUv; varying float vF; varying float vAge; varying vec4 vOwn; varying float vBefore;
        void main() {
          vUv = uv; vOwn = aOwn;
          float age = fract(uClock / aOwn.x + aOwn.y); vAge = age;
          float r = length(position);
          float high = max(r - 0.992, 0.0);
          // It climbs, sways for a while, and in the last fifth lets go of the star.
          float up = smoothstep(0.0, 0.45, age) * (1.0 + 0.10 * sin(uClock * 0.7 + aOwn.w)) + 2.6 * pow(max(age - 0.8, 0.0) * 5.0, 2.0);
          vec3 p = position / r * (0.992 + high * up);
          // None is thinner than a pixel: it gets fainter instead, and does not break up into dots.
          float least = 0.6 * uPixel * length((modelViewMatrix * vec4(p, 1.0)).xyz) / length(modelMatrix[0].xyz);
          vThin = min(1.0, aThick / least);
          p += normal * max(least - aThick, 0.0);
          vec4 q = modelViewMatrix * vec4(p, 1.0);
          vF = abs(dot(normalize(normalMatrix * normal), normalize(q.xyz)));
          // The star is behind it: how far from its middle the line of sight goes on.
          vec3 eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
          vec3 ray = normalize(p - eye);
          float middle = -dot(eye, ray);
          vBefore = middle > 0.0 ? 1.0 - smoothstep(0.975, 1.0, length(eye + ray * middle)) : 0.0;
          gl_Position = projectionMatrix * q;
        }`,
      fragmentShader: `uniform float uClock, uK; uniform vec3 uA, uB; varying float vThin; varying vec2 vUv; varying float vF; varying float vAge; varying vec4 vOwn; varying float vBefore;
        float h(float x) { return fract(sin(x * 127.1) * 43758.5); }
        float n(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          float t = vUv.x;
          float foot = 0.35 + 0.9 * pow(abs(2.0 * t - 1.0), 2.0);
          // Knots of gas run from one foot to the other.
          float knots = 0.04 + 1.5 * pow(n(t * 5.0 + vOwn.w - uClock * 0.55), 3.0) + 0.35 * pow(n(t * 13.0 + vOwn.w * 2.0 - uClock * 1.3), 4.0);
          float shines = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.82, 1.0, vAge));
          float a = vF * vF * foot * knots * uK * vOwn.z * shines * vThin;
          gl_FragColor = vec4(mix(uA, uB, clamp(a, 0.0, 1.0)) * a * (1.0 - 0.8 * vBefore), min(0.9 * a, 0.65) * vBefore);
        }`,
    }),
  );
  mesh.scale.setScalar(radius);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return mesh;
}
