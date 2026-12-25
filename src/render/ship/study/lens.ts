import {
  AdditiveBlending,
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  TubeGeometry,
  type Vector2,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';

/** Arches of gas that follow the star's magnetic field: many fine threads from one foot to the other. */
export function arches(
  radius: number,
  places: readonly { way: Vector3; along: Vector3; size: number }[],
  k: number,
  tint: [Color, Color] = [new Color(2.4, 0.4, 0.07), new Color(3, 1.2, 0.35)],
): Group {
  const all = new Group();
  const rng = makeRng(derive(0, 'arches'));
  places.forEach(({ way, along, size }) => {
    const out = way.clone().normalize();
    const run = along.clone().addScaledVector(out, -along.dot(out)).normalize();
    const side = new Vector3().crossVectors(out, run);
    for (let i = 0; i < 70; i++) {
      const wide = size * (0.35 + 0.65 * rng.float()) * radius;
      const high = wide * rng.range(0.7, 2.1);
      const lean = rng.range(-0.35, 0.35);
      const off = rng.range(-0.16, 0.16) * size * radius;
      const shift = rng.range(-0.1, 0.1) * size * radius;
      const points = Array.from({ length: 25 }, (_, j) => {
        const t = (j / 24) * Math.PI;
        const lift = Math.sin(t) ** 0.8 * high;
        return out
          .clone()
          .multiplyScalar(radius * 0.985)
          .addScaledVector(run, shift + Math.cos(t) * wide * (1 + 0.25 * Math.sin(t)))
          .addScaledVector(side, off * (1 + 1.4 * Math.sin(t)) + lean * lift * 0.5)
          .addScaledVector(out, lift);
      });
      const thick = radius * size * rng.range(0.006, 0.016);
      const m = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          uK: { value: k * rng.range(0.25, 1.1) },
          uSeed: { value: rng.range(0, 90) },
          ...{ uA: { value: tint[0] }, uB: { value: tint[1] } },
        },
        vertexShader:
          'varying vec2 vUv; varying float vF; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
        fragmentShader: `uniform float uK; uniform float uSeed; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv; varying float vF;
          float h(float x) { return fract(sin(x * 127.1) * 43758.5); }
          float n(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
          void main() {
            float t = vUv.x;
            float foot = 0.35 + 0.9 * pow(abs(2.0 * t - 1.0), 2.0);
            float knots = 0.04 + 1.5 * pow(n(t * 5.0 + uSeed), 3.0);
            float a = vF * vF * foot * knots * uK;
            gl_FragColor = vec4(mix(uA, uB, a) * a, 1.0);
          }`,
      });
      const tube = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 90, thick, 6), m);
      tube.renderOrder = 3;
      all.add(tube);
    }
  });
  return all;
}

/** How much the picture is produced, from 0. `sun` is the star on the screen, -1 to 1, and `size` its radius in screen heights. */
export function lens(level: number, sun: Vector2, size: number, aspect: number): Mesh[] {
  const quad = (frag: string, order: number, depthTest: boolean) => {
    const m = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest,
        blending: AdditiveBlending,
        uniforms: {
          uSun: { value: sun },
          uSize: { value: size },
          uAspect: { value: aspect },
          uLevel: { value: level },
        },
        vertexShader:
          'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
        fragmentShader: `uniform vec2 uSun; uniform float uSize; uniform float uAspect; uniform float uLevel; varying vec2 vP;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.7; a *= 0.5; } return s; }
          ${frag}`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = order;
    return m;
  };
  const glass = quad(
    `float ghost(vec2 c, float r, float soft) { float d = length((vP - c) * vec2(uAspect, 1.0) * 0.5);
        float hex = d; return smoothstep(r, r - soft, hex) * (0.35 + 0.65 * smoothstep(r * 0.55, r, hex)); }
    void main() {
      vec2 p = (vP - uSun) * vec2(uAspect, 1.0) * 0.5;
      float d = length(p);
      float ang = atan(p.y, p.x);
      vec3 c = vec3(0.0);
      // The glare of the star itself: a halo and fine rays.
      float rays = pow(noise(vec2(ang * 14.0, 3.0)), 3.0) + 0.6 * pow(noise(vec2(ang * 41.0, 9.0)), 4.0);
      float out1 = max(0.0, d - uSize * 0.8);
      c += vec3(1.1, 0.55, 0.28) * (0.10 * exp(-out1 * 9.0) + rays * 0.34 * max(0.0, uLevel - 1.0) * exp(-out1 * 6.0)) * smoothstep(uSize * 0.96, uSize * 1.02, d);
      // One thin streak across the picture.
      c += vec3(0.35, 0.65, 1.5) * exp(-abs(p.y) * 520.0) * exp(-abs(p.x) * 2.1) * (0.35 + 0.9 * (uLevel - 1.0));
      c += vec3(0.25, 0.5, 1.3) * exp(-abs(p.y) * 60.0) * exp(-abs(p.x) * 2.4) * 0.16 * uLevel;
      // Reflections inside the lens, on the line from the star through the middle.
      c += vec3(0.25, 0.5, 0.9) * ghost(-uSun * 0.32, 0.05, 0.006) * 0.16 * max(0.0, uLevel - 1.0);
      c += vec3(0.9, 0.35, 0.5) * ghost(-uSun * 0.58, 0.095, 0.008) * 0.12 * max(0.0, uLevel - 1.0);
      c += vec3(0.3, 0.9, 0.7) * ghost(uSun * 0.35, 0.022, 0.004) * 0.2 * max(0.0, uLevel - 1.0);
      c += vec3(0.8, 0.6, 0.3) * ghost(-uSun * 0.86, 0.03, 0.005) * 0.2 * max(0.0, uLevel - 1.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
    50,
    false,
  );
  return level > 0 ? [glass] : [];
}
