import {
  type BufferGeometry,
  BufferGeometry as Geometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderChunk,
  SphereGeometry,
  Vector3,
} from 'three';
import { derive, makeRng, type Rng } from '@/core/prng';
import { patch } from './develop';
import { ball, blend, both, carve, egg, type Field, join, limb, noise, skin } from './flesh';

/**
 * A head, in metres: y is up, z the way it looks, and the eyes lie at y = 0. Nobody in particular. The hair is drawn back
 * to a knot, as one would wear it under a helmet.
 */
const EYE = { x: 0.0315, y: -0.001, z: 0.0705, r: 0.0125 } as const;

const flesh = blend([
  [egg([0, 0.034, -0.016], [0.0735, 0.082, 0.092]), 0],
  [egg([0, 0.046, 0.036], [0.055, 0.044, 0.05]), 0.03],
  [egg([0, -0.028, 0.03], [0.0525, 0.074, 0.053]), 0.03],
  [both(limb([0.0515, -0.05, -0.004], [0.0135, -0.0965, 0.0625], 0.0125, 0.011)), 0.03],
  [egg([0, -0.0985, 0.0695], [0.013, 0.011, 0.012]), 0.02],
  [both(egg([0.0425, -0.024, 0.053], [0.018, 0.0125, 0.02])), 0.03],
  [both(egg([0.033, -0.06, 0.049], [0.0195, 0.032, 0.023])), 0.032],
  [both(limb([0.014, 0.0185, 0.0815], [0.047, 0.0175, 0.061], 0.0062, 0.0055)), 0.014],
  [limb([0, 0.012, 0.0815], [0, -0.034, 0.1015], 0.0058, 0.0072), 0.013],
  [egg([0, -0.0395, 0.1015], [0.0088, 0.0078, 0.009]), 0.008],
  [both(egg([0.0115, -0.0435, 0.0915], [0.0062, 0.0062, 0.0085])), 0.006],
  [egg([0, -0.066, 0.07], [0.027, 0.02, 0.0185]), 0.018],
]);
const lips = blend([
  [both(limb([0.0035, -0.0612, 0.0888], [0.0238, -0.0668, 0.0765], 0.0036, 0.0013)), 0],
  [both(limb([0.0, -0.0728, 0.0868], [0.0215, -0.0682, 0.0765], 0.0043, 0.0015)), 0.0022],
]);
/** The gap between the lids: how far a place lies outside it, seen from the front. */
const gap = (x: number, y: number) => {
  const u = (x - EYE.x) / 0.0148;
  const lean = 0.0012 * u;
  const w = Math.max(0, 1 - u * u);
  const top = EYE.y + lean + 0.0048 * w ** 0.7;
  const low = EYE.y + lean - 0.0045 * w ** 0.85;
  return Math.max(y - top, low - y, (Math.abs(u) - 1) * 0.012);
};
const face: Field = (x, y, z) => {
  const s = Math.abs(x);
  let d = flesh(x, y, z);
  if (z > 0.02 && y < 0.04 && y > -0.13) {
    // The eye lies in a hollow, deepest by the nose.
    d = carve(d, egg([0.031, 0.0005, 0.0955], [0.0215, 0.0125, 0.0185])(s, y, z), 0.014);
    d = carve(d, ball([0.0175, 0.003, 0.0905], 0.0062)(s, y, z), 0.01);
    const lid = Math.max(ball([EYE.x, EYE.y, EYE.z], EYE.r + 0.0016)(s, y, z), -gap(s, y));
    const fold = ball([EYE.x, EYE.y + 0.0035, EYE.z - 0.0002], EYE.r + 0.0014)(s, y, z);
    d = join(d, y > EYE.y + 0.0078 ? join(lid, fold, 0.002) : lid, 0.0042);
    d = Math.max(d, -Math.max(gap(s, y), -(z - EYE.z), ball([EYE.x, EYE.y, EYE.z], 0.03)(s, y, z)));
    d = join(d, lips(x, y, z), 0.0045);
    d = carve(d, egg([0, -0.067, 0.089], [0.0185, 0.0017, 0.011])(x, y, z), 0.0016);
    d = carve(d, both(egg([0.0056, -0.0478, 0.0975], [0.0032, 0.0032, 0.0052]))(x, y, z), 0.0018);
    d = carve(d, limb([0, -0.0515, 0.0948], [0, -0.0572, 0.0938], 0.0014, 0.0018)(x, y, z), 0.005);
    // The fold beside the nose, and the hollow under the lip.
    d = carve(d, limb([0.017, -0.043, 0.0915], [0.0305, -0.062, 0.0835], 0.0006, 0.0002)(s, y, z), 0.007);
    d = carve(d, egg([0, -0.0835, 0.0915], [0.013, 0.004, 0.007])(x, y, z), 0.009);
  }
  if (s > 0.055) {
    // An ear: a leaf that stands off a little, with a rim and a bowl.
    const [u, v, w] = [s - 0.0755 - (-0.008 - z) * 0.26, y + 0.012 - (z + 0.008) * 0.25, z + 0.008];
    const k = Math.hypot(v / (v > 0 ? 0.025 : 0.024), w / (0.0138 + v * 0.12));
    const leaf = Math.max(Math.abs(u) - 0.0014 - 0.0038 * Math.exp(-(((k - 0.88) / 0.1) ** 2)) - 0.0028 * Math.exp(-(((k - 0.5) / 0.12) ** 2)) * Math.min(1, Math.max(0, (v + 0.012) * 90)) + 0.0012 * Math.exp(-((k / 0.35) ** 2)), (k - 1) * 0.0138);
    d = join(d, leaf - 0.0012, 0.006);
  }
  return d;
};
const neck = blend([
  [limb([0, -0.075, -0.022], [0, -0.18, -0.042], 0.0445, 0.05), 0],
  [both(limb([0.049, -0.05, -0.024], [0.011, -0.178, 0.002], 0.0085, 0.008)), 0.02],
  [limb([0, -0.115, 0.022], [0, -0.17, 0.008], 0.011, 0.012), 0.02],
]);
const whole: Field = (x, y, z) => join(face(x, y, z), neck(x, y, z), 0.022);

/** Where the hair begins, as a height for each way round the head. */
const hairline = (x: number, z: number) => {
  const s = Math.abs(x);
  const front = 0.0635 - 3 * s * s + 0.004 * Math.exp(-(((s - 0.036) / 0.011) ** 2)) + 0.0022 * noise(x * 160, 3, z * 160) + 0.0016 * noise(x * 700, 7, z * 700);
  // Down before the ear, up over it, and down again behind.
  const t = Math.min(1, Math.max(0, (0.052 - z) / 0.03));
  const behind = Math.min(1, Math.max(0, (-0.02 - z) / 0.03));
  return front + (0.012 - front) * t * t * (3 - 2 * t) - 0.085 * behind;
};
const KNOT: [number, number, number] = [0, 0.022, -0.128];

/** Skin through which some light goes, red farthest. */
function skinMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#b07a58', roughness: 0.46 });
  return patch(m, (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <lights_physical_pars_fragment>',
        ShaderChunk.lights_physical_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',
          'vec3 gWrap = vec3(0.34, 0.13, 0.07); vec3 irradiance = pow(clamp((dot(geometryNormal, directLight.direction) + gWrap) / (1.0 + gWrap), 0.0, 1.0), vec3(1.15)) * directLight.color;',
        ),
      )
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOwn; uniform mat3 normalMatrix;
        float sh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float sn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(sh(i), sh(i + vec3(1,0,0)), f.x), mix(sh(i + vec3(0,1,0)), sh(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(sh(i + vec3(0,0,1)), sh(i + vec3(1,0,1)), f.x), mix(sh(i + vec3(0,1,1)), sh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float pores(vec3 p) { return 0.6 * sn(p * 1700.0) + 0.4 * sn(p * 3300.0); }
        float spot(vec3 c, vec3 r) { vec3 q = (vec3(abs(vOwn.x), vOwn.yz) - c) / r; return exp(-dot(q, q)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 tone = diffuseColor.rgb;
        tone *= 0.86 + 0.20 * sn(vOwn * 60.0) + 0.10 * sn(vOwn * 240.0);
        float warm = 0.8 * spot(vec3(0.044, -0.032, 0.075), vec3(0.018, 0.016, 0.03)) + 0.8 * spot(vec3(0.0, -0.040, 0.105), vec3(0.013, 0.010, 0.02)) + 0.7 * spot(vec3(0.078, -0.01, -0.01), vec3(0.012, 0.035, 0.03)) + 0.35 * spot(vec3(0.0, -0.105, 0.075), vec3(0.02, 0.012, 0.03));
        tone = mix(tone, tone * vec3(1.12, 0.74, 0.68), clamp(warm * 0.6, 0.0, 1.0));
        tone *= 1.0 - 0.34 * spot(vec3(0.031, 0.0, 0.085), vec3(0.021, 0.013, 0.03));
        // The lips.
        float u = abs(vOwn.x) / 0.0235;
        float up = -0.0577 - 0.0088 * u * u + 0.0016 * exp(-pow((u - 0.2) / 0.14, 2.0)) - 0.0010 * exp(-u * u * 60.0), down = -0.0788 + 0.0110 * u * u;
        float lip = smoothstep(0.0012, -0.0006, vOwn.y - up) * smoothstep(-0.0014, 0.0008, vOwn.y - down) * smoothstep(1.02, 0.9, u) * step(0.07, vOwn.z);
        tone = mix(tone, vec3(0.30, 0.085, 0.068) * (0.8 + 0.4 * sn(vec3(vOwn.x * 1400.0, vOwn.y * 160.0, 1.0))), lip * 0.8);
        // Dark where the lids meet the lashes, and the shadow of cut hair at the edge of the brow.
        diffuseColor.rgb = tone;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + 0.12 * (sn(vOwn * 900.0) - 0.5), 0.30, lip * 0.7);\nroughnessFactor -= 0.08 * spot(vec3(0.0, 0.05, 0.09), vec3(0.03, 0.02, 0.03));')
      .replace(
        '#include <normal_fragment_maps>',
        `{ float e = 0.00022; float a = pores(vOwn); float k = smoothstep(0.0012, 0.0002, length(fwidth(vOwn)));
          vec3 g = vec3(pores(vOwn + vec3(e,0,0)), pores(vOwn + vec3(0,e,0)), pores(vOwn + vec3(0,0,e))) - a;
          normal = normalize(normal - normalMatrix * g * 0.16 * k); }`,
      );
  });
}

/** Threads as thin three-sided tubes, all in one. */
function threads(lines: readonly { points: Vector3[]; r: number; shade: number }[]): BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const index: number[] = [];
  const [run, a, b] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { points, r, shade } of lines) {
    const base = p.length / 3;
    points.forEach((q, i) => {
      run.copy(points[Math.min(i + 1, points.length - 1)]!).sub(points[Math.max(i - 1, 0)]!).normalize();
      a.set(0.3, 0.2, 0.93).cross(run).normalize();
      b.crossVectors(run, a);
      const thin = r * (1 - 0.75 * (i / (points.length - 1)) ** 3);
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * Math.PI * 2;
        const [x, y] = [Math.cos(t), Math.sin(t)];
        const m = [a.x * x + b.x * y, a.y * x + b.y * y, a.z * x + b.z * y] as const;
        p.push(q.x + m[0] * thin, q.y + m[1] * thin, q.z + m[2] * thin);
        n.push(...m);
        c.push(shade, shade, shade);
      }
      if (i === 0) return;
      for (let k = 0; k < 3; k++) {
        const [s, t] = [base + (i - 1) * 3 + k, base + (i - 1) * 3 + ((k + 1) % 3)];
        index.push(s, t, s + 3, t, t + 3, s + 3);
      }
    });
  }
  const g = new Geometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  g.setIndex(index);
  return g;
}

const slope = (f: Field, p: Vector3, out: Vector3) => {
  const e = 0.0008;
  const d = f(p.x, p.y, p.z);
  return out.set(f(p.x + e, p.y, p.z) - d, f(p.x, p.y + e, p.z) - d, f(p.x, p.y, p.z + e) - d).normalize();
};
/** The head without the face's small parts, which the hair never touches. */
const scalp: Field = (x, y, z) => join(flesh(x, y, z), neck(x, y, z), 0.022);

/** Hair combed from the hairline back to the knot, close to the head, with some that has come loose. */
function hair(rng: Rng): BufferGeometry {
  const lines: { points: Vector3[]; r: number; shade: number }[] = [];
  const [n, go] = [new Vector3(), new Vector3()];
  const knot = new Vector3(...KNOT);
  for (let tries = 0; tries < 60000 && lines.length < 15000; tries++) {
    const p = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize().multiplyScalar(0.12);
    p.y += 0.03;
    for (let i = 0; i < 6; i++) p.addScaledVector(slope(scalp, p, n), -scalp(p.x, p.y, p.z));
    const above = p.y - hairline(p.x, p.z);
    if (above < 0 || p.y < -0.075 || Math.abs(p.x) > 0.085) continue;
    // Thicker at the edge, where the roots can be seen.
    if (above > 0.02 && rng.float() < 0.45) continue;
    const loose = rng.float() < 0.008;
    const lift = (loose ? rng.range(0.004, 0.012) : rng.range(0.001, 0.0065)) * Math.min(1, 0.25 + above * 40);
    const points = [p.clone()];
    const sway = rng.range(-1, 1) * (loose ? 0.5 : 0.1);
    const lock = noise(p.x * 95, p.y * 95, p.z * 95);
    for (let i = 0; i < 15; i++) {
      go.copy(knot).sub(p);
      const left = go.length();
      if (left < 0.026) break;
      go.normalize();
      slope(scalp, p, n);
      go.addScaledVector(n, -go.dot(n)).normalize();
      go.addScaledVector(n.clone().cross(go), sway * 0.35 + lock * 0.22).normalize();
      p.addScaledVector(go, 0.0125);
      const want = lift * Math.min(1, (i + 1) / 3) + (loose ? 0.004 * Math.sin(i * 0.8 + sway * 9) * 0.5 : 0);
      p.addScaledVector(slope(scalp, p, n), want + 0.0014 * lock - scalp(p.x, p.y, p.z));
      points.push(p.clone());
    }
    if (points.length > 3) lines.push({ points, r: rng.range(0.0002, 0.00038), shade: rng.range(0.55, 1.4) });
  }
  // The knot itself: hair wound round and round.
  for (let i = 0; i < 1500; i++) {
    const [turn, out, tilt] = [rng.range(0, 7), rng.range(0.4, 1), rng.normal() * 0.35];
    const points = Array.from({ length: 16 }, (_, k) => {
      const a = turn + k * 0.26;
      const r = 0.027 * out;
      const w = 0.019 * Math.sqrt(1 - out * out * 0.8) * Math.sign(tilt) + tilt * 0.01 * Math.sin(a);
      return new Vector3(KNOT[0] + r * Math.cos(a), KNOT[1] + r * Math.sin(a), KNOT[2] - 0.004 + w);
    });
    lines.push({ points, r: rng.range(0.0002, 0.00034), shade: rng.range(0.5, 1.3) });
  }
  return threads(lines);
}

function brows(rng: Rng): BufferGeometry {
  const lines: { points: Vector3[]; r: number; shade: number }[] = [];
  const n = new Vector3();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 300; i++) {
      const t = rng.float();
      const thick = 0.0027 * (1 - 0.72 * t) * (t < 0.1 ? 0.6 + 4 * t : 1);
      const x = 0.0135 + 0.036 * t;
      // Drawn together and up at the middle: afraid for somebody.
      const y = 0.0165 + 0.0068 * Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.5) - 0.0065 * Math.max(0, t - 0.62) * 2.6 + 0.0022 * (1 - t) ** 3 + rng.range(-1, 1) * thick;
      const p = new Vector3(side * x, y, 0.12);
      for (let k = 0; k < 14; k++) p.z -= face(p.x, p.y, p.z) * 0.9;
      const way = new Vector3(side * (0.35 + 0.75 * t), 0.75 - 1.15 * t + rng.range(-0.15, 0.15), 0.12).normalize();
      const long = rng.range(0.0045, 0.0085);
      const points = Array.from({ length: 5 }, (_, k) => {
        const q = p.clone().addScaledVector(way, (k / 4) * long);
        return q.addScaledVector(slope(face, q, n), 0.0006 * k * 0.6 - face(q.x, q.y, q.z));
      });
      lines.push({ points, r: rng.range(0.0001, 0.00017), shade: rng.range(0.7, 1.4) });
    }
    for (const up of [1, -1])
      for (let i = 0; i < (up > 0 ? 95 : 40); i++) {
        const u = rng.range(-0.92, 0.98);
        const w = 1 - u * u;
        const y = EYE.y + 0.0012 * u + (up > 0 ? 0.0048 * w ** 0.7 : -0.0045 * w ** 0.85);
        const x = EYE.x + u * 0.0148;
        const r = EYE.r + 0.0014;
        const p = new Vector3(side * x, y, EYE.z + Math.sqrt(Math.max(0, r * r - (x - EYE.x) ** 2 - (y - EYE.y) ** 2)));
        const long = (up > 0 ? 0.0046 : 0.0022) * rng.range(0.7, 1.1);
        const points = Array.from({ length: 5 }, (_, k) => {
          const t = k / 4;
          return p.clone().add(new Vector3(side * u * 0.5 * t * long, up * long * 0.75 * t * t, long * 0.85 * (t - 0.35 * t * t)));
        });
        lines.push({ points, r: up > 0 ? 0.00016 : 0.0001, shade: 0.4 });
      }
  }
  return threads(lines);
}

function eyeMaterial(look: Vector3): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.06 });
  return patch(m, (s) => {
    s.uniforms.uLook = { value: look.normalize() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = normalize(position);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn; uniform vec3 uLook; float eh(float x) { return fract(sin(x * 91.7) * 4375.5); }')
      .replace(
        '#include <color_fragment>',
        `vec3 w = normalize(vOwn); float a = acos(clamp(dot(w, uLook), -1.0, 1.0));
        vec3 e1 = normalize(cross(uLook, vec3(0.0, 1.0, 0.0))); float t = atan(dot(w, cross(e1, uLook)), dot(w, e1));
        vec3 white = mix(vec3(0.66, 0.60, 0.56), vec3(0.50, 0.30, 0.25), smoothstep(0.6, 1.3, a));
        float ray = mix(eh(floor(t * 22.0)), eh(floor(t * 22.0) + 1.0), fract(t * 22.0));
        vec3 iris = mix(vec3(0.16, 0.075, 0.025), vec3(0.055, 0.024, 0.010), smoothstep(0.25, 0.47, a)) * (0.7 + 0.8 * ray);
        vec3 c = mix(iris, white, smoothstep(0.455, 0.505, a));
        c *= smoothstep(0.17, 0.205, a);
        diffuseColor.rgb = c;`,
      );
  });
}

/** `near` false is for somebody far off: hair in one piece, and larger cells. */
export function head(seed: string, look: Vector3, near = true): Group {
  const g = new Group();
  const rng = makeRng(derive(0, seed));
  g.add(new Mesh(skin(whole, [-0.1, -0.21, -0.13], [0.1, 0.13, 0.125], near ? 0.00135 : 0.003), skinMaterial()));
  const cap = skin(
    (x, y, z) => Math.max(whole(x, y, z) - 0.0007, (hairline(x, z) + 0.006 - y) * 0.7, -0.07 - y),
    [-0.1, -0.09, -0.13],
    [0.1, 0.13, 0.1],
    near ? 0.0022 : 0.004,
  );
  const under = patch(new MeshStandardMaterial({ color: '#120b08', roughness: 0.75 }));
  g.add(new Mesh(cap, under), new Mesh(new SphereGeometry(0.0235, 24, 16).scale(1, 1, 0.72).translate(KNOT[0], KNOT[1], KNOT[2] - 0.004), under));
  const strand = patch(new MeshStandardMaterial({ color: new Color('#2c1a11'), roughness: 0.42, vertexColors: true }));
  if (near) g.add(new Mesh(hair(rng), strand), new Mesh(brows(rng), strand));
  for (const side of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(EYE.r, 48, 32), eyeMaterial(look.clone()));
    eye.position.set(side * EYE.x, EYE.y, EYE.z);
    g.add(eye);
  }
  return g;
}
