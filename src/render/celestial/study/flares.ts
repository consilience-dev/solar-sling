import {
  AddEquation,
  BufferGeometry,
  CatmullRomCurve3,
  type Color,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  type IUniform,
  Matrix3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector3,
  ZeroFactor,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';

const TUNING = {
  places: 24,
  threads: 64,
  /** So many of them are wide and faint: the glow of the whole bundle. */
  veils: 9,
  /** Half the way from foot to foot, in radii of the star. Few are large. */
  size: [0.035, 0.16],
  large: 1.6,
  high: [0.8, 1.7],
  /** The share of them that rise at the edge of the star before the camera, where they are seen against the sky. */
  atEdge: 0.34,
  /** How far they spread along that edge and across it, rad. */
  spread: [0.55, 0.05],
  /** How far the threads of one bundle keep apart, in shares of its size. */
  apart: 0.085,
  /** One flare builds up, stands, and breaks loose in so long, s. */
  life: [15, 30],
  along: 32,
  next: 0.002,
};

/** A flat band along a curve. The shader turns it to the camera. `aNext` is a little farther on, `uv` along and across. */
function ribbon(curve: CatmullRomCurve3): BufferGeometry {
  const { along } = TUNING;
  const [position, next, uv, index]: number[][] = [[], [], [], []];
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    const at = curve.getPointAt(t);
    const on = curve.getTangentAt(t).multiplyScalar(TUNING.next).add(at);
    for (const side of [-1, 1]) {
      position!.push(...at);
      next!.push(...on);
      uv!.push(t, side);
    }
    const k = 2 * i;
    if (i < along) index!.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const g = new BufferGeometry().setIndex(index!);
  g.setAttribute('position', new Float32BufferAttribute(position!, 3));
  g.setAttribute('aNext', new Float32BufferAttribute(next!, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv!, 2));
  return g;
}

/** One flare in a life: how it stands on the star. The columns are its run, its way out, and the side of both. */
export function stand(place: number, life: number, eye: Vector3, look: Vector3): Matrix3 {
  const rng = makeRng(derive(life * TUNING.places + place, 'flare'));
  const [along, across] = TUNING.spread as [number, number];
  const out = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
  const run = new Vector3(rng.normal(), rng.normal(), rng.normal());
  const far = eye.length();
  if (rng.float() < TUNING.atEdge && far > 1) {
    // The edge is a ring round the way to the camera. The middle of the picture is nearest to one point of it.
    const to = eye.clone().divideScalar(far);
    const middle = look.clone().addScaledVector(to, -look.dot(to));
    if (middle.lengthSq() < 1e-6) middle.copy(run).addScaledVector(to, -run.dot(to));
    middle.normalize().applyAxisAngle(to, rng.normal() * along);
    const up = Math.acos(1 / far) - Math.abs(rng.normal()) * across;
    out.copy(to).multiplyScalar(Math.cos(up)).addScaledVector(middle, Math.sin(up));
    // Its side is turned to us.
    run
      .crossVectors(to, out)
      .normalize()
      .addScaledVector(to, 0.4 * rng.normal());
  }
  run.addScaledVector(out, -run.dot(out)).normalize();
  const side = new Vector3().crossVectors(run, out);
  return new Matrix3().set(run.x, out.x, side.x, run.y, out.y, side.y, run.z, out.z, side.z);
}

export interface Flares {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Before a frame: where the camera is and looks, seen from the star, in its radii. */
  update(eye: Vector3, look: Vector3): void;
}

/**
 * Solar flares: bundles of fine threads that stand on the star from foot to foot. Each builds up out of the surface, with
 * gas running along it, and at last tears off or falls back. The next one rises elsewhere. As on the Sun, it glows before
 * the sky and is dark before the star, which is hotter. All are one draw.
 */
export function flares(
  radius: number,
  bright: number,
  tint: readonly [Color, Color],
  clock: IUniform<number>,
): Flares {
  const rng = makeRng(derive(0, 'flares'));
  const all: BufferGeometry[] = [];
  const lives: { life: number; start: number; seen: number }[] = [];
  const out = new Vector3(0, 1, 0);
  const run = new Vector3(1, 0, 0);
  const side = new Vector3(0, 0, 1);
  for (let place = 0; place < TUNING.places; place++) {
    const size =
      TUNING.size[0]! + (TUNING.size[1]! - TUNING.size[0]!) * rng.float() ** TUNING.large;
    const life = rng.range(TUNING.life[0]!, TUNING.life[1]!);
    const start = rng.float();
    lives.push({ life, start, seen: Number.NaN });
    const tall = rng.range(TUNING.high[0]!, TUNING.high[1]!);
    const tilt = rng.range(-0.35, 0.35);
    for (let i = 0; i < TUNING.threads; i++) {
      const isVeil = i < TUNING.veils;
      // Shells one inside the other, the outer ones thinner spread.
      const wide = size * (0.4 + 0.6 * rng.float() ** 0.8);
      const high = wide * tall * rng.range(0.72, 1.25);
      const lean = tilt + rng.range(-0.22, 0.22);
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
      const g = ribbon(new CatmullRomCurve3(points));
      const { count } = g.getAttribute('position');
      const own = [life, start, isVeil ? 0.09 : 0.15 + 1.5 * rng.float() ** 2, rng.range(0, 90)];
      const values = Array.from({ length: count }, () => own).flat();
      g.setAttribute('aOwn', new Float32BufferAttribute(values, 4));
      g.setAttribute('aPlace', new Float32BufferAttribute(new Float32Array(count).fill(place), 1));
      g.setAttribute('aThick', new Float32BufferAttribute(new Float32Array(count).fill(thick), 1));
      all.push(g);
    }
  }
  const turns = lives.map(() => new Matrix3());
  const mesh = new Mesh(
    mergeGeometries(all),
    new ShaderMaterial({
      ...{ side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending },
      ...{ blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
      // What covers the stars of the sky stays as it was.
      ...{ blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor },
      uniforms: {
        ...{ uClock: clock, uPixel: { value: 0.001 }, uTurn: { value: turns } },
        ...{ uK: { value: bright }, uA: { value: tint[0] }, uB: { value: tint[1] } },
      },
      vertexShader: `attribute vec4 aOwn; attribute float aThick, aPlace; attribute vec3 aNext; uniform mat3 uTurn[${TUNING.places}]; uniform float uClock, uPixel; varying float vThin; varying vec2 vUv; varying float vAge; varying vec4 vOwn; varying float vBefore;
        vec3 lift(vec3 p, float up) { float r = length(p); return p / r * (0.992 + max(r - 0.992, 0.0) * up); }
        void main() {
          vUv = uv; vOwn = aOwn;
          float age = fract(uClock / aOwn.x + aOwn.y); vAge = age;
          // It climbs and sways for a while. In the last quarter it lets go of the star, or falls back.
          float up = smoothstep(0.0, 0.4, age) * (1.0 + 0.10 * sin(uClock * 0.7 + aOwn.w));
          float end = max(age - 0.75, 0.0) * 4.0;
          up = mod(aPlace, 2.0) < 0.5 ? up + 2.2 * end * end : up * (1.0 - end * end);
          mat3 turn = uTurn[int(aPlace + 0.5)];
          vec3 p = turn * lift(position, up), run = turn * lift(aNext, up) - p;
          vec3 eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
          vec3 across = normalize(cross(run, p - eye) + 1e-9);
          // None is thinner than a pixel: it gets fainter instead, and does not break up into dots.
          float least = 0.6 * uPixel * length(p - eye);
          vThin = min(1.0, aThick / least);
          p += across * uv.y * max(least, aThick);
          vec4 q = modelViewMatrix * vec4(p, 1.0);
          // The star is behind it: how far from its middle the line of sight goes on.
          vec3 ray = normalize(p - eye);
          float middle = -dot(eye, ray);
          vBefore = middle > 0.0 ? 1.0 - smoothstep(0.975, 1.0, length(eye + ray * middle)) : 0.0;
          gl_Position = projectionMatrix * q;
        }`,
      fragmentShader: `uniform float uClock, uK; uniform vec3 uA, uB; varying float vThin; varying vec2 vUv; varying float vAge; varying vec4 vOwn; varying float vBefore;
        float h(float x) { return fract(sin(x * 127.1) * 43758.5); }
        float n(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          float t = vUv.x;
          float foot = 0.35 + 0.9 * pow(abs(2.0 * t - 1.0), 2.0);
          // Knots of gas run from one foot to the other.
          float knots = 0.24 + 1.5 * pow(n(t * 5.0 + vOwn.w - uClock * 0.55), 3.0) + 0.35 * pow(n(t * 13.0 + vOwn.w * 2.0 - uClock * 1.3), 4.0);
          float shines = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.82, 1.0, vAge));
          // As round as a thread.
          float a = (1.0 - vUv.y * vUv.y) * foot * knots * uK * vOwn.z * shines * vThin;
          gl_FragColor = vec4(mix(uA, uB, clamp(a, 0.0, 1.0)) * a * (1.0 - 0.8 * vBefore), min(0.9 * a, 0.65) * vBefore);
        }`,
    }),
  );
  mesh.scale.setScalar(radius);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(eye, look) {
      for (const [i, one] of lives.entries()) {
        const now = Math.floor(clock.value / one.life + one.start);
        if (now === one.seen) continue;
        one.seen = now;
        turns[i]!.copy(stand(i, now, eye, look));
      }
    },
  };
}
