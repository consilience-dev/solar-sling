import {
  type BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  BufferGeometry as Geometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderChunk,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { derive, makeRng } from '@/core/prng';
import { patch } from './develop';
import { ball, blend, both, carve, egg, type Field, join, limb, noise, skin } from './flesh';

/**
 * The head of PG's character, in metres: y is up, z the way it looks, and the eyes lie at y = 0. A square jaw, heavy
 * straight brows, a strong nose, a day's beard, and curls over cropped sides. Its expression is made of a few numbers.
 */
export interface Mood {
  /** Of the inner and the outer end of the brows: how far up, in mm. And how far they are drawn together. */
  inner: number;
  outer: number;
  knit: number;
  /** How far the eyes are open, 1 at rest, and how far the lower lids press up, 0 to 1. */
  open: number;
  press: number;
  /** How far the mouth is open, and how far its corners go up and out, in mm. */
  mouth: number;
  corner: number;
  wide: number;
  /** Creases across the brow, and beside the nose, 0 to 1. */
  furrow: number;
  fold: number;
  /** Which way the eyes look. */
  look: Vector3;
}
export const CALM: Mood = {
  ...{
    inner: 0,
    outer: 0,
    knit: 0,
    open: 1,
    press: 0,
    mouth: 0,
    corner: 0,
    wide: 0,
    furrow: 0,
    fold: 0.2,
  },
  look: new Vector3(0, 0, 1),
};
/** What he looks like at the window in PG's picture: the brows drawn up in the middle, the lips parted. */
export const DREAD: Mood = {
  ...{
    inner: 5.4,
    outer: -2.6,
    knit: 3.4,
    open: 1.04,
    press: 0.3,
    mouth: 4.4,
    corner: -3.0,
    wide: -1.6,
    furrow: 1,
    fold: 0.7,
  },
  look: new Vector3(0, 0, 1),
};
export const FURY: Mood = {
  ...{
    inner: -4.2,
    outer: 2.4,
    knit: 4.0,
    open: 0.86,
    press: 0.6,
    mouth: 6.0,
    corner: -1.2,
    wide: 1.5,
    furrow: 0.35,
    fold: 1,
  },
  look: new Vector3(0, 0, 1),
};
const EYE = { x: 0.0325, y: -0.002, z: 0.0715, r: 0.0132, half: 0.0163 } as const;
const MOUTH = -0.069;

const flesh = blend([
  [egg([0, 0.036, -0.018], [0.0755, 0.083, 0.094]), 0],
  [egg([0, 0.044, 0.032], [0.0595, 0.046, 0.0525]), 0.025],
  [egg([0, -0.03, 0.026], [0.056, 0.076, 0.055]), 0.03],
  // The corner of the jaw, and its edge to the chin.
  [both(limb([0.0585, -0.02, -0.012], [0.049, -0.066, 0.0], 0.0095, 0.0095)), 0.03],
  [both(limb([0.048, -0.068, 0.002], [0.019, -0.1095, 0.0635], 0.0098, 0.0098)), 0.026],
  [egg([0, -0.1085, 0.0705], [0.0205, 0.0125, 0.0125]), 0.018],
  [both(egg([0.0455, -0.026, 0.052], [0.0175, 0.0105, 0.0205])), 0.028],
  [both(egg([0.0362, -0.053, 0.043], [0.0185, 0.034, 0.0235])), 0.034],
  [egg([0, -0.069, 0.0685], [0.0285, 0.0225, 0.0205]), 0.02],
]);
const nose = (x: number, y: number, z: number, d: number) => {
  let n = limb([0, 0.012, 0.0865], [0, -0.037, 0.1085], 0.0068, 0.007)(x, y, z);
  n = join(n, egg([0, -0.0435, 0.1075], [0.0088, 0.0074, 0.0092])(x, y, z), 0.009);
  n = join(n, both(egg([0.0125, -0.0465, 0.0945], [0.0068, 0.0064, 0.0098]))(x, y, z), 0.0095);
  return join(d, n, 0.013);
};
const neck = blend([
  [limb([0, -0.07, -0.026], [0, -0.21, -0.05], 0.0525, 0.058), 0],
  [both(limb([0.051, -0.045, -0.028], [0.013, -0.185, 0.006], 0.0105, 0.0095)), 0.022],
  [egg([0, -0.138, 0.024], [0.008, 0.0125, 0.008]), 0.025],
]);

/** The gap between the lids, seen from the front: the height of its upper and lower edge at `x`. */
const lids = (m: Mood, x: number): [number, number, number] => {
  const u = (x - EYE.x) / EYE.half;
  const w = Math.max(0, 1 - u * u);
  const lean = 0.0011 * u - 0.00012 * m.inner * u;
  // Highest a little toward the nose, and flat on top, as under a heavy brow.
  const high = 0.0058 * m.open * w ** 0.62 * (1 - 0.12 * u);
  const low = 0.0046 * (1 - 0.55 * m.press) * w ** 0.8;
  return [EYE.y + lean + high, EYE.y + lean - low, u];
};
/** The middle of the brow at `t`, from its inner end 0 to its outer end 1: x and y. */
const brow = (m: Mood, t: number): [number, number] => {
  const x = 0.0125 - 0.0008 * m.knit + (0.0415 + 0.0006 * m.knit) * t;
  const own =
    0.0138 +
    0.0062 * Math.sin(Math.min(1, t / 0.7) * Math.PI * 0.5) -
    0.0125 * Math.max(0, t - 0.68);
  const pull = 0.001 * (m.inner * (1 - t) ** 1.7 + m.outer * t ** 1.3 * (1 - 0.3 * t));
  return [x, own + pull];
};

export interface Shape {
  whole: Field;
  face: Field;
}
function shape(m: Mood): Shape {
  const drop = m.mouth * 0.001;
  const gapH = 0.0007 + drop * 0.62;
  const wide = 0.0262 + m.wide * 0.001;
  const end = MOUTH + m.corner * 0.001;
  const lift = m.press * 0.0035;
  const ridge = [0.05, 0.45, 0.85].map((t) => {
    const [x, y] = brow(m, t);
    return [x, y - 0.0015, 0] as const;
  });
  const upper = both(
    limb([0.0048, MOUTH + 0.0062, 0.0892], [wide - 0.001, end + 0.0005, 0.0755], 0.0036, 0.0011),
  );
  const lower = both(
    limb([0.0, MOUTH - 0.0062, 0.0873], [wide - 0.003, end - 0.0014, 0.0752], 0.005, 0.0014),
  );
  const face: Field = (x, y0, z) => {
    const s = Math.sqrt(x * x + 4e-6);
    // The jaw swings down with the mouth, and takes all below it along.
    const down =
      Math.min(1, Math.max(0, (MOUTH - y0) / 0.014 + 0.35)) *
      Math.min(1, Math.max(0, (z + 0.02) / 0.05));
    const y = y0 + drop * 1.15 * down;
    let d = flesh(x, y, z);
    if (z > 0.015 && y0 < 0.085 && y0 > -0.14) {
      d = join(
        d,
        limb(
          [ridge[0]![0], ridge[0]![1], 0.0835],
          [ridge[1]![0], ridge[1]![1], 0.0765],
          0.0068,
          0.0066,
        )(s, y0, z),
        0.012,
      );
      d = join(
        d,
        limb(
          [ridge[1]![0], ridge[1]![1], 0.0765],
          [ridge[2]![0], ridge[2]![1], 0.0585],
          0.0066,
          0.0055,
        )(s, y0, z),
        0.012,
      );
      d = carve(d, egg([0.0325, -0.001, 0.0975], [0.0215, 0.0118, 0.0185])(s, y0, z), 0.012);
      d = carve(d, ball([0.0172, 0.0035, 0.0925], 0.0066)(s, y0, z), 0.009);
      d = nose(x, y0, z, d);
      const [top, low, u] = lids(m, s);
      const gap = Math.max(y0 - top, low - y0, (Math.abs(u) - 1) * 0.012);
      const orb = ball([EYE.x, EYE.y, EYE.z], EYE.r + 0.0017)(s, y0, z);
      const fold = ball([EYE.x, EYE.y + 0.0042, EYE.z - 0.0004], EYE.r + 0.0016)(s, y0, z);
      const lid = Math.max(y0 > top + 0.0022 ? join(orb, fold, 0.0015) : orb, -gap);
      d = join(d, lid, 0.0038);
      // The bag under the eye, pressed up when the eye narrows.
      d = join(
        d,
        limb(
          [0.021, -0.0098 + lift, 0.0815],
          [0.043, -0.0088 + lift, 0.0735],
          0.0014,
          0.001,
        )(s, y0, z),
        0.008,
      );
      d = Math.max(d, -Math.max(gap, EYE.z - z, ball([EYE.x, EYE.y, EYE.z], 0.03)(s, y0, z)));
      d = join(d, upper(x, y0, z), 0.0042);
      d = join(d, lower(x, y, z), 0.005);
      // Between the lips.
      const m1 = Math.min(1, s / (wide - 0.002));
      const hi = MOUTH + 0.0014 - 0.0011 * Math.exp(-((s / 0.004) ** 2)) + (end - MOUTH) * m1 * m1;
      const lo = hi - 0.0006 - gapH * 2 * Math.max(0, 1 - m1 ** 2.6) ** 0.6;
      const open = Math.max(y0 - hi, lo - y0, (s - wide + 0.002) * 0.7, 0.066 - z);
      d = carve(d, open, 0.0014);
      d = carve(d, both(egg([0.0072, -0.0528, 0.0985], [0.0042, 0.0032, 0.006]))(x, y0, z), 0.0018);
      d = carve(
        d,
        limb([0, -0.0555, 0.0965], [0, -0.0605, 0.0955], 0.0012, 0.0018)(x, y0, z),
        0.005,
      );
      d = carve(
        d,
        limb(
          [0.0195, -0.045, 0.0925],
          [0.0345, -0.069 + m.corner * 0.0008, 0.0795],
          0.0008 + 0.0011 * m.fold,
          0.0004,
        )(s, y0, z),
        0.007,
      );
      d = carve(d, egg([0, -0.0865, 0.0935], [0.0145, 0.0042, 0.0075])(x, y, z), 0.009);
      d = carve(d, limb([0, -0.107, 0.0865], [0, -0.113, 0.0855], 0.0008, 0.0008)(x, y, z), 0.006);
      if (y0 > 0.004 && m.furrow > 0) {
        // Lines across the forehead, highest where the brow goes up, and two upright ones between the brows.
        const arch = 0.004 * Math.exp(-((s / 0.02) ** 2)) * Math.sign(m.inner);
        const over =
          Math.exp(-(((y0 - 0.047) / 0.013) ** 2)) *
          Math.exp(-((s / 0.034) ** 4)) *
          Math.max(0, m.inner) *
          0.2;
        d +=
          0.0011 *
          over *
          Math.max(
            0,
            Math.cos(((y0 - arch + 0.0012 * noise(x * 90, 1, 2)) / 0.0092) * Math.PI * 2),
          ) **
            5;
        const pinch =
          Math.exp(-(((y0 - 0.018 - 0.0005 * m.inner) / 0.0105) ** 2)) * Math.min(1, m.knit / 4);
        d += 0.0021 * pinch * Math.exp(-(((s - 0.0056 - 0.1 * (y0 - 0.018)) / 0.0013) ** 2));
        d -= 0.0014 * pinch * Math.exp(-(((s - 0.0098) / 0.0024) ** 2));
      }
    }
    if (s > 0.055 && y0 > -0.06 && y0 < 0.04) {
      const [u, v, w] = [
        s - 0.0738 - (-0.008 - z) * 0.32,
        y0 + 0.012 - (z + 0.008) * 0.25,
        z + 0.008,
      ];
      const k = Math.hypot(v / (v > 0 ? 0.0245 : 0.0245), w / (0.0142 + v * 0.12));
      const in2 = Math.hypot((v + 0.002) / 0.0115, (w - 0.0035) / 0.0072);
      const leaf = Math.max(
        Math.abs(u) -
          0.0016 -
          0.0036 * Math.exp(-(((k - 0.88) / 0.1) ** 2)) -
          0.0026 *
            Math.exp(-(((k - 0.52) / 0.11) ** 2)) *
            Math.min(1, Math.max(0, (0.004 - w) * 160)),
        (k - 1) * 0.0142,
      );
      d = join(d, leaf - 0.0011, 0.005);
      d = carve(d, (in2 - 1) * 0.007 + Math.max(0, 0.004 - u) * 0.6, 0.003);
    }
    return d;
  };
  return { face, whole: (x, y, z) => join(face(x, y, z), neck(x, y, z), 0.018) };
}
const GLSL_LIDS = `
  uniform float uOpen, uPress, uInner; uniform vec3 uMouth;
  float lidGap(vec3 p) { float x = abs(p.x), u = (x - ${EYE.x}) / ${EYE.half}, w = max(0.0, 1.0 - u * u); float lean = 0.0011 * u - 0.00012 * uInner * u;
    float a = ${EYE.y.toFixed(4)} + lean + 0.0058 * uOpen * pow(w, 0.62) * (1.0 - 0.12 * u), b = ${EYE.y.toFixed(4)} + lean - 0.0046 * (1.0 - 0.55 * uPress) * pow(w, 0.8);
    return max(max(p.y - a, b - p.y), (abs(u) - 1.0) * 0.012); }`;

/** Where the long hair ends at the sides, and where the cropped hair does. */
const crown = (x: number, z: number) => {
  const t = Math.min(1, Math.max(0, (0.055 - z) / 0.035));
  return (
    0.0655 -
    0.6 * Math.max(0, Math.abs(x) - 0.03) ** 1.5 +
    (0.062 - 0.0655) * t * t * (3 - 2 * t) -
    0.035 * Math.min(1, Math.max(0, (-0.05 - z) / 0.05))
  );
};

/** Skin through which some light goes, red farthest; with a day's beard, and hair cropped short at the sides. */
function skinMaterial(m0: Mood): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#bd8a66', roughness: 0.46 });
  // The back of the head shades the inside of the mouth: its far side alone lies too close to the lower lip.
  m.shadowSide = DoubleSide;
  return patch(m, (s) => {
    Object.assign(s.uniforms, {
      ...{ uOpen: { value: m0.open }, uPress: { value: m0.press }, uInner: { value: m0.inner } },
      uMouth: {
        value: new Vector3(m0.mouth * 0.001, 0.0262 + m0.wide * 0.001, MOUTH + m0.corner * 0.001),
      },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <lights_physical_pars_fragment>',
        ShaderChunk.lights_physical_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',
          'vec3 gWrap = vec3(0.30, 0.12, 0.07); vec3 irradiance = pow(clamp((dot(geometryNormal, directLight.direction) + gWrap) / (1.0 + gWrap), 0.0, 1.0), vec3(1.15)) * directLight.color;',
        ),
      )
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOwn; uniform mat3 normalMatrix;
        ${GLSL_LIDS}
        float sh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float sn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(sh(i), sh(i + vec3(1,0,0)), f.x), mix(sh(i + vec3(0,1,0)), sh(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(sh(i + vec3(0,0,1)), sh(i + vec3(1,0,1)), f.x), mix(sh(i + vec3(0,1,1)), sh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float pores(vec3 p) { return 0.6 * sn(p * 1500.0) + 0.4 * sn(p * 3000.0); }
        float spot(vec3 c, vec3 r) { vec3 q = (vec3(abs(vOwn.x), vOwn.yz) - c) / r; return exp(-dot(q, q)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 tone = diffuseColor.rgb; float ax = abs(vOwn.x); float yy = vOwn.y + uMouth.x * 1.15 * smoothstep(${MOUTH + 0.004}, ${MOUTH - 0.01}, vOwn.y);
        tone *= 0.88 + 0.16 * sn(vOwn * 55.0) + 0.08 * sn(vOwn * 240.0);
        float warm = 0.7 * spot(vec3(0.046, -0.034, 0.07), vec3(0.018, 0.016, 0.03)) + 1.0 * spot(vec3(0.0, -0.046, 0.112), vec3(0.016, 0.011, 0.02)) + 1.0 * spot(vec3(0.081, -0.01, -0.01), vec3(0.012, 0.035, 0.03));
        tone = mix(tone, tone * vec3(1.10, 0.76, 0.68), clamp(warm * 0.75, 0.0, 1.0));
        // Darker round the eyes.
        tone *= 1.0 - 0.40 * spot(vec3(0.0325, -0.002, 0.085), vec3(0.021, 0.012, 0.03));
        // The beard: the upper lip, the chin, the edge of the jaw up to the ear.
        float jaw = smoothstep(-0.052, -0.074, yy + 0.30 * (0.06 - vOwn.z) * smoothstep(0.02, 0.05, ax) * 0.0 - 0.36 * smoothstep(0.03, 0.062, ax) * 0.08);
        float cheek = smoothstep(0.028, 0.046, ax + 0.55 * (-0.062 - yy)) + smoothstep(-0.086, -0.094, yy) + spot(vec3(0.0, -0.0905, 0.09), vec3(0.008, 0.007, 0.03));
        float lipHair = smoothstep(-0.0545, -0.0575, vOwn.y) * smoothstep(0.034, 0.024, ax) * step(0.06, vOwn.z);
        float beard = clamp(max(jaw * clamp(cheek, 0.0, 1.0), lipHair), 0.0, 1.0) * smoothstep(-0.128, -0.112, vOwn.y) * smoothstep(-0.022, 0.0, vOwn.z + 0.3 * (vOwn.y + 0.07) * 0.0);
        float bristle = 0.55 + 0.55 * step(0.45, sn(vOwn * vec3(2300.0, 1500.0, 2300.0)));
        tone = mix(tone, vec3(0.085, 0.062, 0.052), 0.60 * beard * bristle);
        // Cropped sides, thinner downward.
        float side = smoothstep(0.052, 0.036, vOwn.z + 0.10 * (vOwn.y - 0.02)) * smoothstep(-0.040 - 0.35 * max(0.0, -0.02 - vOwn.z), 0.030, vOwn.y) * step(0.03, max(ax, -vOwn.z));
        side *= 1.0 - smoothstep(-0.004, -0.012, vOwn.y) * smoothstep(-0.028, -0.022, vOwn.z) * smoothstep(0.012, 0.008, vOwn.z);
        float burn = smoothstep(0.012, 0.018, vOwn.z) * smoothstep(0.036, 0.031, vOwn.z) * smoothstep(-0.046, -0.028, vOwn.y) * step(0.05, ax) * step(vOwn.y, 0.03);
        float crop = clamp(max(side * step(ax, 0.0795), burn), 0.0, 1.0); crop *= 0.75 + 0.4 * step(0.4, sn(vOwn * vec3(4200.0, 2200.0, 4200.0)));
        tone = mix(tone, vec3(0.020, 0.015, 0.014), clamp(crop, 0.0, 0.96));
        // The lips.
        float u = ax / uMouth.y; float end = uMouth.z; float mid = ${MOUTH};
        float up = mix(mid + 0.0098 + 0.0012 * exp(-pow((u - 0.2) / 0.13, 2.0)) - 0.0010 * exp(-u * u * 70.0), end + 0.0012, u * u);
        float down = mix(mid - 0.0112, end - 0.0012, pow(u, 2.4));
        float lip = smoothstep(0.0010, -0.0004, vOwn.y - up) * smoothstep(-0.0010, 0.0006, yy - down) * smoothstep(1.02, 0.93, u) * step(0.066, vOwn.z);
        tone = mix(tone, mix(vec3(0.30, 0.105, 0.075), vec3(0.42, 0.16, 0.12), step(vOwn.y, mid)) * (0.85 + 0.3 * sn(vec3(vOwn.x * 1300.0, vOwn.y * 150.0, 1.0))), lip * 0.85);
        // The hollow of the mouth.
        tone = mix(tone, vec3(0.05, 0.012, 0.010), smoothstep(0.0880, 0.0845, vOwn.z) * smoothstep(0.98, 0.85, u) * smoothstep(0.0045, 0.002, abs(yy - mid + 0.0)) * step(0.0, vOwn.z - 0.05));
        // The dark edge of the lids.
        float gap = lidGap(vOwn); float edge = step(0.07, vOwn.z);
        tone *= 1.0 - 0.88 * smoothstep(0.0016, 0.0004, gap) * edge * step(${EYE.y.toFixed(4)}, vOwn.y) - 0.40 * smoothstep(0.0012, 0.0002, gap) * edge * step(vOwn.y, ${EYE.y.toFixed(4)});
        diffuseColor.rgb = tone;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + 0.12 * (sn(vOwn * 900.0) - 0.5) + 0.12 * beard + 0.3 * crop, 0.34, lip * 0.7);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{ float e = 0.00025; float a = pores(vOwn); float k = smoothstep(0.0012, 0.0002, length(fwidth(vOwn)));
          vec3 g = vec3(pores(vOwn + vec3(e,0,0)), pores(vOwn + vec3(0,e,0)), pores(vOwn + vec3(0,0,e))) - a;
          normal = normalize(normal - normalMatrix * g * (0.12 + 0.35 * max(beard, crop)) * k); }`,
      );
  });
}

/** Threads as thin three-sided tubes, all in one. */
function threads(
  lines: readonly { points: Vector3[]; r: number; shade: number }[],
): BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const index: number[] = [];
  const [run, a, b] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { points, r, shade } of lines) {
    const base = p.length / 3;
    points.forEach((q, i) => {
      run
        .copy(points[Math.min(i + 1, points.length - 1)]!)
        .sub(points[Math.max(i - 1, 0)]!)
        .normalize();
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
  return out
    .set(f(p.x + e, p.y, p.z) - d, f(p.x, p.y + e, p.z) - d, f(p.x, p.y, p.z + e) - d)
    .normalize();
};
type Line = { points: Vector3[]; r: number; shade: number };

/** Curls: thick locks that rise, turn over and lie on one another, each of many threads side by side. */
function curls(rng: Rng, locks: number): BufferGeometry {
  const lines: Line[] = [];
  const [n, a, b, flow] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let tries = 0, made = 0; tries < locks * 30 && made < locks; tries++) {
    const p = new Vector3(rng.normal(), rng.normal(), rng.normal())
      .normalize()
      .multiplyScalar(0.11);
    p.y += 0.04;
    for (let i = 0; i < 5; i++) p.addScaledVector(slope(flesh, p, n), -flesh(p.x, p.y, p.z));
    if (p.y < crown(p.x, p.z) + 0.002) continue;
    made++;
    slope(flesh, p, n);
    // Forward over the brow in front, and down at the back.
    flow.set(p.x * 5 + rng.normal() * 0.55, rng.normal() * 0.4, 0.5 + rng.normal() * 0.6);
    if (p.z < -0.03) flow.set(p.x * 4 + rng.normal() * 0.5, -0.6, -0.5 + rng.normal() * 0.5);
    a.copy(flow).addScaledVector(n, -flow.dot(n)).normalize();
    b.crossVectors(n, a);
    const front = Math.max(0, p.z - 0.03) * 10;
    const big = rng.range(0.0085, 0.0145);
    const turn = rng.range(1.15, 1.75) * Math.PI * (rng.float() < 0.5 ? 1 : -1);
    const reach = rng.range(0.012, 0.026) + 0.006 * front;
    const lift =
      rng.range(0.001, 0.011) *
        (1 - 0.6 * Math.min(1, Math.max(0, (Math.abs(p.x) - 0.045) / 0.02))) +
      0.004 * front;
    const side = rng.range(-0.6, 0.6);
    const shade = rng.range(0.6, 1.35);
    const wide = rng.range(0.0036, 0.0058);
    const middle = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16;
      const at = t * turn;
      return p
        .clone()
        .addScaledVector(n, lift * Math.min(1, t * 3) + big * (1 - Math.cos(at)) * 0.62)
        .addScaledVector(a, reach * t + big * Math.abs(Math.sin(at)) * 0.7)
        .addScaledVector(b, big * Math.sin(at) * 0.95 + side * 0.012 * t);
    });
    for (let k = 0; k < 40; k++) {
      const [w, h] = [Math.sqrt(rng.float()), rng.float() * Math.PI * 2];
      const [u, v] = [w * Math.cos(h) * wide, w * Math.sin(h) * wide * 0.55];
      const stray = rng.float() < 0.04 ? rng.normal() * 0.003 : 0;
      const points = middle.map((q, i) => {
        const t = i / 16;
        // Full in the middle, drawn to a point at the end.
        const full = Math.min(1, 0.55 + t * 2) * (1 - 0.85 * t ** 3);
        const c = q
          .clone()
          .addScaledVector(b, u * full + stray * t)
          .addScaledVector(n, v * full + stray * t);
        const d = flesh(c.x, c.y, c.z);
        return d < 0.001 ? c.addScaledVector(n, 0.001 - d) : c;
      });
      lines.push({ points, r: rng.range(0.00026, 0.00042), shade: shade * rng.range(0.75, 1.25) });
    }
  }
  return threads(lines);
}

function brows(rng: Rng, m: Mood, face: Field): BufferGeometry {
  const lines: Line[] = [];
  const n = new Vector3();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 1050; i++) {
      const t = rng.float();
      const thick = 0.0043 * (1 - 0.62 * t ** 1.5) * Math.min(1, 0.62 + t * 4);
      const [bx, by] = brow(m, t);
      const p = new Vector3(side * bx, by + rng.range(-1, 1) * thick, 0.12);
      for (let k = 0; k < 14; k++) p.z -= face(p.x, p.y, p.z) * 0.9;
      const [x2, y2] = brow(m, Math.min(1, t + 0.05));
      const [x1, y1] = brow(m, Math.max(0, t - 0.05));
      const way = new Vector3(side * (x2 - x1), y2 - y1, 0).normalize();
      way.y += 0.75 * (1 - t) ** 2 - 0.12 + rng.range(-0.15, 0.15);
      way.normalize();
      const long = rng.range(0.0055, 0.0095);
      const points = Array.from({ length: 5 }, (_, k) => {
        const q = p.clone().addScaledVector(way, (k / 4) * long);
        return q.addScaledVector(slope(face, q, n), 0.0005 + 0.0004 * k - face(q.x, q.y, q.z));
      });
      lines.push({ points, r: rng.range(0.00016, 0.00026), shade: rng.range(0.5, 1.0) });
    }
    for (let i = 0; i < 90; i++) {
      const u = rng.range(-0.8, 0.98);
      const x = EYE.x + u * EYE.half;
      const [y] = lids(m, x);
      const r = EYE.r + 0.0016;
      const p = new Vector3(
        side * x,
        y,
        EYE.z + Math.sqrt(Math.max(0, r * r - (x - EYE.x) ** 2 - (y - EYE.y) ** 2)),
      );
      const long = 0.0042 * rng.range(0.7, 1.1);
      const points = Array.from({ length: 4 }, (_, k) => {
        const t = k / 3;
        return p
          .clone()
          .add(
            new Vector3(
              side * u * 0.5 * t * long,
              long * 0.6 * t * t,
              long * 0.8 * (t - 0.35 * t * t),
            ),
          );
      });
      lines.push({ points, r: 0.0002, shade: 0.3 });
    }
  }
  return threads(lines);
}

/** An eye, wet, in the shadow of its upper lid. */
function eyeMaterial(m0: Mood): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.07 });
  return patch(m, (s) => {
    s.uniforms.uLook = { value: m0.look.clone().normalize() };
    s.uniforms.uOpen = { value: m0.open };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = normalize(position);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vOwn; uniform vec3 uLook; uniform float uOpen; float eh(float x) { return fract(sin(x * 91.7) * 4375.5); }',
      )
      .replace(
        '#include <color_fragment>',
        `vec3 w = normalize(vOwn); float a = acos(clamp(dot(w, uLook), -1.0, 1.0));
        vec3 e1 = normalize(cross(uLook, vec3(0.0, 1.0, 0.0))); vec3 e2 = cross(e1, uLook); float t = atan(dot(w, e2), dot(w, e1));
        vec3 white = mix(vec3(0.62, 0.55, 0.51), vec3(0.46, 0.25, 0.20), smoothstep(0.7, 1.2, a));
        float ray = mix(eh(floor(t * 22.0)), eh(floor(t * 22.0) + 1.0), fract(t * 22.0));
        // Brighter below, where the light that enters above comes out again.
        vec3 iris = mix(vec3(0.26, 0.105, 0.030), vec3(0.030, 0.012, 0.006), smoothstep(0.30, 0.50, a)) * (0.55 + 0.7 * ray) * (1.0 - 0.75 * dot(w, e2) * 2.0);
        vec3 c = mix(max(iris, 0.0), white, smoothstep(0.50, 0.55, a)); c *= smoothstep(0.19, 0.235, a);
        c *= 1.0 - 0.72 * smoothstep(0.05, 0.40 * uOpen, w.y);
        diffuseColor.rgb = c;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `{ vec3 k = w - normalize(uLook + 0.26 * e2 - 0.20 * e1); totalEmissiveRadiance += vec3(1.5, 1.45, 1.4) * smoothstep(0.105, 0.075, length(k)) + vec3(0.10, 0.09, 0.09) * smoothstep(0.10, 0.06, length(w - normalize(uLook - 0.30 * e2 + 0.22 * e1))); }`,
      );
  });
}

/** Two rows of teeth, seen only when the mouth is open. */
function teeth(m: Mood): Group {
  const g = new Group();
  const white = patch(new MeshStandardMaterial({ color: '#8d8271', roughness: 0.4 }));
  for (const [up, y] of [
    [1, MOUTH + 0.0014],
    [-1, MOUTH - 0.0098 - m.mouth * 0.00125],
  ] as const)
    for (let i = -5; i <= 5; i++) {
      const k = i * (up > 0 ? 0.165 : 0.14);
      const size = up > 0 ? [0.0043, 0.0036, 0.0034, 0.0032, 0.0035, 0.0035][Math.abs(i)]! : 0.003;
      const tooth = new Mesh(
        new SphereGeometry(1, 16, 12).scale(size, up > 0 ? 0.0052 : 0.0045, 0.0026),
        white,
      );
      tooth.position.set(0.0255 * Math.sin(k), y, 0.0555 + 0.0245 * Math.cos(k));
      tooth.rotation.y = k;
      g.add(tooth);
    }
  return g;
}

/** `near` false is for somebody far off: larger cells, fewer curls. */
export function head(seed: string, m: Mood, near = true): Group {
  const g = new Group();
  const rng = makeRng(derive(0, seed));
  const { whole, face } = shape(m);
  g.add(
    new Mesh(
      skin(whole, [-0.1, -0.225, -0.135], [0.1, 0.135, 0.13], near ? 0.00125 : 0.003),
      skinMaterial(m),
    ),
  );
  // The mass of the hair under the curls.
  const bed = skin(
    (x, y, z) =>
      Math.max(
        flesh(x, y, z) - 0.007 - 0.004 * noise(x * 90, y * 90, z * 90),
        (crown(x, z) + 0.004 + 0.002 * noise(x * 120, 0, z * 120) - y) * 0.8,
      ),
    [-0.1, -0.02, -0.14],
    [0.1, 0.15, 0.11],
    near ? 0.002 : 0.004,
  );
  const under = patch(new MeshStandardMaterial({ color: '#080605', roughness: 0.8 }));
  const strand = patch(
    new MeshStandardMaterial({ color: new Color('#3a2a22'), roughness: 0.36, vertexColors: true }),
  );
  g.add(new Mesh(bed, under), new Mesh(curls(rng, near ? 460 : 220), strand));
  if (near) g.add(new Mesh(brows(rng, m, face), strand), teeth(m));
  for (const side of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(EYE.r, 48, 32), eyeMaterial(m));
    eye.position.set(side * EYE.x, EYE.y, EYE.z);
    g.add(eye);
  }
  return g;
}
