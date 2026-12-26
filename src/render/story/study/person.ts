import {
  type BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  DoubleSide,
  Float32BufferAttribute,
  BufferGeometry as Geometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three';
import { patch } from './develop';
import { type Field, join, limb, noise, type P3, skin } from './flesh';
import { DREAD, head, type Mood } from './head';

type Limb = readonly [P3, P3, P3, P3];
/** One of the crew, 1.75 m tall, in the ship's suit. z is ahead. The left of the body is +x. */
export interface Pose {
  hip: P3;
  chest: P3;
  neck: P3;
  /** Where the head's middle is, and how it is turned: down, aside, over. */
  head: P3;
  turn: P3;
  /** Of the left and right: shoulder, elbow, wrist, knuckles; hip, knee, ankle, toes. */
  arms: readonly [Limb, Limb];
  legs: readonly [Limb, Limb];
}

const STRIDE: Pose = {
  hip: [0, 0.94, 0],
  chest: [0.015, 1.25, 0.075],
  neck: [0, 1.455, 0.125],
  head: [0.0, 1.618, 0.19],
  turn: [0.06, -0.22, 0.05],
  arms: [
    [
      [0.192, 1.4, 0.125],
      [0.292, 1.14, 0.15],
      [0.205, 1.2, 0.36],
      [0.18, 1.245, 0.425],
    ],
    [
      [-0.198, 1.4, 0.05],
      [-0.315, 1.165, -0.13],
      [-0.265, 0.97, 0.05],
      [-0.26, 0.925, 0.115],
    ],
  ],
  legs: [
    [
      [0.088, 0.9, -0.02],
      [0.095, 0.5, -0.12],
      [0.1, 0.24, -0.46],
      [0.1, 0.1, -0.41],
    ],
    [
      [-0.088, 0.9, 0.03],
      [-0.1, 0.72, 0.42],
      [-0.095, 0.31, 0.34],
      [-0.095, 0.25, 0.49],
    ],
  ],
};
export const RUN2 = STRIDE;
/** The same a step later, with left and right changed: the right arm is ahead, and the badge can be seen. */
export const RUN: Pose = (() => {
  const m = (p: P3): P3 => [-p[0], p[1], p[2]];
  const all = (l: Limb) => l.map(m) as unknown as Limb;
  return {
    ...{ hip: m(STRIDE.hip), chest: m(STRIDE.chest), neck: m(STRIDE.neck), head: m(STRIDE.head) },
    turn: [0.02, -0.12, -0.05],
    arms: [all(STRIDE.arms[1]), all(STRIDE.arms[0])],
    legs: [all(STRIDE.legs[1]), all(STRIDE.legs[0])],
  };
})();

const mix = (a: P3, b: P3, t: number): P3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** An egg that lies along a line and is wider than it is deep. */
const slab = (a: P3, b: P3, wide: number, deep: number, wide2: number, deep2: number): Field => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const [uy, uz] = [(b[1] - a[1]) / l, (b[2] - a[2]) / l];
  return (x, y, z) => {
    const t = Math.min(
      1,
      Math.max(
        0,
        ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]) + (z - a[2]) * (b[2] - a[2])) /
          (l * l),
      ),
    );
    const [px, py, pz] = [
      x - a[0] - (b[0] - a[0]) * t,
      y - a[1] - (b[1] - a[1]) * t,
      z - a[2] - (b[2] - a[2]) * t,
    ];
    const [w, d] = [wide + (wide2 - wide) * t, deep + (deep2 - deep) * t];
    // Ahead and up, seen from the line.
    const [ahead, along] = [pz * uy - py * uz, py * uy + pz * uz];
    const k = Math.hypot(px / w, ahead / d, along / d);
    return (k - 1) * Math.min(w, d) * 0.92;
  };
};
/** Folds of cloth round a bend: strong near it, and laid across the limb. */
const folds = (at: P3, along: P3, reach: number, deep: number, seed: number): Field => {
  const l = Math.hypot(...along);
  const u = along.map((k) => k / l) as unknown as P3;
  return (x, y, z) => {
    const [px, py, pz] = [x - at[0], y - at[1], z - at[2]];
    const r2 = (px * px + py * py + pz * pz) / (reach * reach);
    if (r2 > 5) return 0;
    const t = px * u[0] + py * u[1] + pz * u[2];
    const wander = noise(x * 13 + seed, y * 13, z * 13) * 0.022;
    const v = noise((t + wander) * 62 + seed, (px + pz) * 9, (py - px) * 9 + seed);
    return deep * Math.exp(-r2) * (1 - Math.abs(v) * 2.4);
  };
};

function body(p: Pose): Field {
  const parts: [Field, number][] = [
    [
      slab(add(p.hip, [0, -0.02, -0.005]), add(p.hip, [0, 0.1, 0.012]), 0.158, 0.11, 0.136, 0.094),
      0,
    ],
    [
      slab(mix(p.hip, p.chest, 0.25), add(p.chest, [0, -0.02, 0]), 0.132, 0.094, 0.166, 0.114),
      0.06,
    ],
    [
      slab(
        add(p.chest, [0, -0.02, 0.004]),
        add(p.chest, [0, 0.085, 0.018]),
        0.168,
        0.116,
        0.166,
        0.098,
      ),
      0.05,
    ],
    [limb(add(p.neck, [0, -0.035, -0.015]), add(p.neck, [0, 0.03, 0.006]), 0.074, 0.06), 0.07],
  ];
  const wrinkle: Field[] = [folds(mix(p.hip, p.chest, 0.36), [0, 1, 0.1], 0.13, 0.0042, 3)];
  for (const [i, [s, e, w, k]] of p.arms.entries()) {
    parts.push([limb(mix(p.neck, s, 0.35), s, 0.054, 0.062), 0.05]);
    parts.push(
      [limb(s, mix(s, e, 0.4), 0.066, 0.057), 0.04],
      [limb(mix(s, e, 0.4), e, 0.057, 0.0445), 0.03],
    );
    parts.push(
      [limb(e, mix(e, w, 0.32), 0.0445, 0.047), 0.014],
      [limb(mix(e, w, 0.32), w, 0.047, 0.0335), 0.02],
    );
    wrinkle.push(
      folds(
        e,
        mix(s, e, -1).map((c, j) => e[j]! - s[j]! + 0 * c) as unknown as P3,
        0.075,
        0.0052,
        i * 7,
      ),
    );
    wrinkle.push(folds(mix(s, p.chest, 0.15), [0.6, 1, 0], 0.085, 0.0042, 20 + i));
    void k;
  }
  for (const [i, [h, k, a]] of p.legs.entries()) {
    parts.push(
      [limb(h, mix(h, k, 0.35), 0.094, 0.084), 0.05],
      [limb(mix(h, k, 0.35), k, 0.084, 0.058), 0.04],
    );
    const calf = mix(k, a, 0.3);
    parts.push([limb(k, calf, 0.056, 0.058), 0.03], [limb(calf, a, 0.058, 0.041), 0.03]);
    wrinkle.push(folds(k, add(k, h.map((c) => -c) as unknown as P3), 0.1, 0.006, 40 + i * 3));
    wrinkle.push(folds(add(h, [0, 0.0, 0.05]), [0.2, 1, 0.3], 0.11, 0.0055, 60 + i));
  }
  return (x, y, z) => {
    let d = parts[0]![0](x, y, z);
    for (let i = 1; i < parts.length; i++)
      d = join(d, parts[i]![0](x, y, z), parts[i]![1] || 0.001);
    if (Math.abs(d) > 0.03) return d;
    for (const w of wrinkle) d -= w(x, y, z);
    // Cloth is never quite smooth.
    return d - 0.0016 * noise(x * 16, y * 11, z * 16);
  };
}

function boot([, k, a, t]: readonly [P3, P3, P3, P3]): Field {
  const heel = add(a, mix(a, t, -0.28).map((c, i) => c - a[i]! - 0) as unknown as P3);
  const shin = mix(a, k, 0.3);
  return (x, y, z) => {
    let d = limb(shin, a, 0.054, 0.05)(x, y, z);
    d = join(d, limb(heel, mix(a, t, 0.5), 0.043, 0.045)(x, y, z), 0.03);
    d = join(d, limb(mix(a, t, 0.4), t, 0.046, 0.036)(x, y, z), 0.03);
    return d;
  };
}
/** A closed hand. */
function fist([, e, w, k]: readonly [P3, P3, P3, P3], side: number): Field {
  const run = new Vector3(k[0] - w[0], k[1] - w[1], k[2] - w[2]);
  const long = run.length();
  run.normalize();
  const inward = new Vector3(-side, -0.25, -0.1)
    .addScaledVector(run, side * run.x + 0.25 * run.y + 0.1 * run.z)
    .normalize();
  const down = new Vector3().crossVectors(run, inward).multiplyScalar(side).normalize();
  const at = (r: number, i: number, d: number): P3 => [
    w[0] + run.x * r + inward.x * i + down.x * d,
    w[1] + run.y * r + inward.y * i + down.y * d,
    w[2] + run.z * r + inward.z * i + down.z * d,
  ];
  const parts: [Field, number][] = [
    [limb(mix(w, e, 0.1), at(0.01, 0, 0), 0.026, 0.024), 0],
    [limb(at(0.03, 0, -0.018), at(long, 0.002, -0.024), 0.0145, 0.0135), 0.02],
    [limb(at(0.03, 0, 0.014), at(long, 0.002, 0.02), 0.0145, 0.0125), 0.02],
  ];
  for (let f = 0; f < 4; f++) {
    const d = -0.0285 + f * 0.0185;
    const r = f === 3 ? 0.0078 : 0.0092;
    const l = long + (f === 1 || f === 2 ? 0.004 : 0);
    parts.push([limb(at(l, 0.002, d), at(l + 0.02, 0.022, d), r + 0.0012, r), 0.006]);
    parts.push([limb(at(l + 0.02, 0.022, d), at(l + 0.0, 0.041, d), r, r), 0.003]);
    parts.push([limb(at(l + 0.0, 0.041, d), at(l - 0.018, 0.028, d), r, r * 0.9), 0.003]);
  }
  parts.push([
    limb(at(0.022, 0.012, -0.03), at(long - 0.012, 0.036, -0.036), 0.0125, 0.0105),
    0.014,
  ]);
  parts.push([
    limb(at(long - 0.012, 0.036, -0.036), at(long + 0.012, 0.047, -0.014), 0.0105, 0.0085),
    0.005,
  ]);
  return (x, y, z) => parts.reduce((d, [f, s]) => join(d, f(x, y, z), s || 0.001), 1);
}

/** The badge: a silver arrowhead of three facets with an orange line between each two. */
function badge(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const [top, left, right, mid] = [
    [128, 14],
    [40, 236],
    [232, 214],
    [138, 158],
  ] as const;
  const facet = (q: readonly (readonly [number, number])[], ink: string) => {
    g.fillStyle = ink;
    g.beginPath();
    for (const [x, y] of q) g.lineTo(x, y);
    g.closePath();
    g.fill();
  };
  facet([top, left, mid], '#d3d1cd');
  facet([top, mid, right], '#8f8d8c');
  facet([left, [140, 192], right, mid], '#b3b0ac');
  g.strokeStyle = '#e07a1e';
  g.lineWidth = 11;
  g.lineCap = 'round';
  for (const [x, y] of [top, left, right] as const) {
    g.beginPath();
    g.moveTo(mid[0], mid[1]);
    g.lineTo(mid[0] + (x - mid[0]) * 0.82, mid[1] + (y - mid[1]) * 0.82);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * PG's uniform: navy, with sage over the shoulders and down the outside of the arms, grey ribs at the sides and knees, a
 * closing that runs from the left of the collar across the chest, a belt, pockets, gaiters, and orange at every fastening.
 */
function suitMaterial(p: Pose): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.62 });
  const lean = Math.atan2(p.chest[2] - p.hip[2], p.chest[1] - p.hip[1]);
  return patch(m, (s) => {
    Object.assign(s.uniforms, {
      ...{
        uSign: { value: badge() },
        uChest: { value: new Vector3(...p.chest) },
        uLean: { value: lean },
      },
      uHip: { value: new Vector3(...p.hip) },
      uLimb: {
        value: [...p.arms, ...p.legs].flatMap((l) => l.slice(0, 3).map((q) => new Vector3(...q))),
      },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn; varying vec3 vOut;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvOwn = position; vOut = normal;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOwn; varying vec3 vOut; uniform mat3 normalMatrix; uniform sampler2D uSign; uniform vec3 uChest, uHip; uniform float uLean; uniform vec3 uLimb[12];
        float px; vec3 gBump; float gRough;
        const vec3 NAVY = vec3(0.014, 0.021, 0.046), SAGE = vec3(0.205, 0.225, 0.165), GREY = vec3(0.050, 0.047, 0.055), PIPE = vec3(0.13, 0.125, 0.12), ORANGE = vec3(0.85, 0.26, 0.02);
        float in_(float d) { return smoothstep(px, -px, d); }
        float seam(float d, float w) { return smoothstep(w + px, w, abs(d)); }
        float slab(vec2 p, vec2 r) { vec2 q = abs(p) - r; return max(q.x, q.y); }
        vec2 bone(vec3 a, vec3 b) { vec3 u = b - a, w = vOwn - a; float t = dot(w, u) / dot(u, u); return vec2(t, length(w - u * clamp(t, 0.0, 1.0))); }
        void ribs(float at, float step_, float k, vec3 along) { float f = fract(at / step_) - 0.5; gBump += along * f * 1.7 * k * smoothstep(step_ * 0.6, step_ * 0.15, px); }`,
      )
      .replace(
        '#include <color_fragment>',
        `px = length(fwidth(vOwn)) * 0.7; gBump = vec3(0.0); gRough = 0.66; vec3 tone = NAVY;
        vec3 q = vOwn - uChest; float cy = q.y * cos(uLean) + q.z * sin(uLean), cx = q.x, ax = abs(cx);
        float best = 1e3; int near = 0;
        for (int i = 0; i < 4; i++) for (int j = 0; j < 2; j++) { vec2 b = bone(uLimb[i * 3 + j], uLimb[i * 3 + j + 1]); float d = b.y - (i > 1 ? 0.012 : 0.0); if (d < best) { best = d; near = i * 2 + j; } }
        int who = near / 2; int part = near - who * 2;
        vec3 A = uLimb[who * 3 + part], B = uLimb[who * 3 + part + 1]; vec2 b = bone(A, B); vec3 run = normalize(B - A);
        float limbSide = who == 0 || who == 2 ? 1.0 : -1.0;
        // Ahead and outward as this limb has them.
        vec3 out_ = normalize(vec3(limbSide, 0.0, 0.0) - run * run.x * limbSide), fore = normalize(cross(run, out_)) * -limbSide;
        vec3 w = normalize((vOwn - A) - run * dot(vOwn - A, run) + 1e-5); float so = dot(w, out_), sf = dot(w, fore);
        bool arm = who < 2 && (b.x > 0.16 || ax > 0.178) && best < 0.085 && !(ax < 0.15 && best > 0.072);
        float yoke = cy - (0.118 - 0.34 * max(0.0, ax - 0.07)); // The lower edge of the sage on the chest and back.
        if (arm) {
          float edge = part == 0 ? 0.05 - so : 0.42 + 0.62 * smoothstep(0.0, 0.75, b.x) - so; // Sage outside, drawn to a point below.
          tone = mix(part == 0 && b.x < 0.45 ? mix(NAVY, GREY, smoothstep(0.30, 0.45, b.x)) : GREY, SAGE, in_(edge * 0.05));
          tone = mix(tone, PIPE, seam(edge * 0.05, 0.0016) * 0.8);
          if (part == 1 && b.x > 0.86) { tone = GREY * 0.8; tone *= 1.0 - 0.6 * seam((b.x - 0.87) * 0.25, 0.0012); }
        } else if (vOwn.y > uHip.y - 0.03 && (who < 2 || b.x < 0.13)) {
          float sideCut = ax - (0.105 + 0.03 * smoothstep(-0.05, 0.10, cy) + 0.02 * smoothstep(-0.16, -0.3, cy));
          float side = in_(-sideCut) * step(cy, 0.075);
          if (side > 0.0) { tone = mix(tone, GREY, side); ribs(cy + 0.35 * ax, 0.0165, side, vec3(0.0, 1.0, 0.0)); }
          tone = mix(tone, NAVY * 0.35, seam(sideCut, 0.001) * step(cy, 0.075));
          tone = mix(tone, SAGE, in_(-yoke) * smoothstep(0.052, 0.054, ax + 0.0));
          tone = mix(tone, PIPE * 1.2, seam(yoke, 0.0014) * step(0.053, ax));
          if (vOut.z > -0.1) {
            // The closing, from the left of the collar over the chest and down to the right hip.
            float path = mix(-0.052, 0.088, smoothstep(-0.02, 0.165, cy)); path = cy < -0.02 ? mix(-0.052, 0.02, smoothstep(-0.06, -0.36, cy)) : path;
            float slope = cy > -0.02 ? 0.62 : 0.97;
            tone = mix(tone, PIPE, in_((abs(cx - path) * slope - 0.0042)));
            tone = mix(tone, ORANGE, in_(slab(mat2(0.8, 0.6, -0.6, 0.8) * (vec2(cx, cy) - vec2(0.080, 0.128)), vec2(0.0065, 0.014))));
          }
          float belt = abs(cy + 0.225) - 0.017; tone = mix(tone, GREY * 0.55, in_(belt)); tone = mix(tone, vec3(0.012), seam(belt, 0.0012));
          tone = mix(tone, ORANGE, in_(slab(vec2(ax - 0.088, cy + 0.225), vec2(0.0055, 0.0185))));
          if (vOut.z > 0.1) { vec2 e = (vec2(cx - 0.098, cy - 0.052) / 0.072) + 0.5;
            if (e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) { vec4 t = texture2D(uSign, e); tone = mix(tone, t.rgb * 0.95, t.a); gRough = mix(gRough, 0.28, t.a); } }
        } else {
          if (part == 0) {
            // A pocket on the outside of the thigh.
            vec2 at = vec2(atan(sf, so) * 0.085 - 0.035, (b.x - 0.42) * 0.42); float d = max(slab(at, vec2(0.05, 0.088)), (at.x * 0.7 - at.y * 0.0 + abs(at.y) * 0.7) - 0.082);
            tone = mix(tone, GREY, in_(d)); tone = mix(tone, PIPE, seam(d, 0.0035));
            tone = mix(tone, ORANGE, in_(slab(at - vec2(0.022, -0.052), vec2(0.0045, 0.014))));
          }
          float knee = length(vec2(atan(so, sf) * 0.06, dot(vOwn - uLimb[who * 3 + 1], part == 0 ? run : run)) / vec2(0.052, 0.075)) - 1.0;
          if (sf > -0.2) { float k = in_(knee * 0.05); tone = mix(tone, GREY, k); ribs(dot(vOwn - uLimb[who * 3 + 1], run), 0.0175, k, run); tone = mix(tone, NAVY * 0.3, seam(knee * 0.05, 0.0015)); }
          if (part == 1) { float g = (0.42 - 0.10 * so - b.x) * 0.4; tone = mix(tone, GREY, in_(g)); tone = mix(tone, PIPE, seam(g, 0.003)); }
        }
        diffuseColor.rgb = tone * (0.92 + 0.16 * sin(vOwn.x * 31.0 + vOwn.y * 17.0) * sin(vOwn.z * 23.0 - vOwn.y * 29.0));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = gRough;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{ float k = smoothstep(0.0011, 0.0003, px); vec3 r = vOwn * 2300.0;
          vec3 g = vec3(cos(r.x + r.y), cos(r.y - r.z), cos(r.z + r.x)); normal = normalize(normal + normalMatrix * (g * 0.09 * k + gBump * 0.55)); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ // The nap of the cloth catches light at its edge.
          float edge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
          outgoingLight += reflectedLight.directDiffuse * edge * 1.3; }
        #include <opaque_fragment>`,
      );
  });
}

/** The standing collar, open in front, with orange along its edge. Drawn round the neck, whose foot is its origin. */
function collar(all: Group, p: Pose) {
  const [navy, orange] = [
    patch(new MeshStandardMaterial({ color: '#1a2440', roughness: 0.66, side: DoubleSide })),
    patch(new MeshStandardMaterial({ color: '#e8820f', roughness: 0.5 })),
  ];
  const high = 0.078;
  const at = (turn: number, t: number, out = 0) => {
    // Lower in front than behind.
    const front = Math.cos(turn);
    const r = 0.079 - 0.013 * t + out;
    return new Vector3(
      r * Math.sin(turn),
      -0.022 - 0.012 * front + t * (high + 0.024 - 0.016 * front),
      r * 1.02 * front + 0.012 - 0.008 * t,
    );
  };
  const gap = (t: number) => 0.03 + 0.38 * t ** 1.5;
  const [n, rows] = [96, 10];
  const points: number[] = [];
  const index: number[] = [];
  for (const out of [0.0032, -0.0032])
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= n; i++) {
        const g = gap(j / rows);
        points.push(...at(g + (i / n) * (Math.PI * 2 - 2 * g), j / rows, out).toArray());
      }
  for (const side of [0, (rows + 1) * (n + 1)])
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const a = side + j * (n + 1) + i;
        index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
  const g = new Geometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const line: Vector3[] = [];
  for (let j = 0; j <= 8; j++) line.push(at(gap(j / 8), j / 8));
  for (let i = 1; i < 40; i++) line.push(at(gap(1) + (i / 40) * (Math.PI * 2 - 2 * gap(1)), 1));
  for (let j = 8; j >= 0; j--) line.push(at(-gap(j / 8), j / 8));
  const c = new Group();
  c.add(
    new Mesh(g, navy),
    new Mesh(new TubeGeometry(new CatmullRomCurve3(line), 260, 0.0046, 10), orange),
  );
  c.position.set(...p.neck);
  c.rotation.x = 0.2;
  all.add(c);
}

const box = (points: readonly P3[], pad: number): [P3, P3] => [
  [0, 1, 2].map((i) => Math.min(...points.map((q) => q[i]!)) - pad) as unknown as P3,
  [0, 1, 2].map((i) => Math.max(...points.map((q) => q[i]!)) + pad) as unknown as P3,
];

/** `fine` is the size of the cells its skin is made of; larger for one far off, which also gets no face. */
export function person(p: Pose, fine = 0.0042, near = true, mood: Mood = DREAD): Group {
  const all = new Group();
  const suit = suitMaterial(p);
  const dark = patch(new MeshStandardMaterial({ color: '#14161b', roughness: 0.5 }));
  const own = patch(new MeshStandardMaterial({ color: '#b5805c', roughness: 0.5 }));
  const put = (g: BufferGeometry, m: MeshStandardMaterial) => all.add(new Mesh(g, m));
  const cloth = body(p);
  // Open at the neck, where the collar stands.
  const [low, high] = box([p.hip, p.neck, ...p.arms.flat(), ...p.legs.flat()], 0.17);
  const top = add(p.neck, [0, 0.006, 0.004]);
  put(
    skin(
      (x, y, z) => {
        const cut = (y - top[1]) * 0.96 - (z - top[2]) * 0.2;
        let d = Math.max(cloth(x, y, z), cut);
        for (const [, e, w] of p.arms) d = Math.max(d, end(x, y, z, e, w, 0));
        return d;
      },
      low,
      high,
      fine,
    ),
    suit,
  );
  collar(all, p);
  for (const [i, l] of p.legs.entries()) {
    const [a, b] = box([l[2]!, l[3]!, mix(l[2]!, l[1]!, 0.35)], 0.085);
    void i;
    put(skin(boot(l), a, b, fine), dark);
  }
  for (const [i, l] of p.arms.entries()) {
    const [a, b] = box([l[2]!, l[3]!], 0.085);
    put(skin(fist(l, i === 0 ? 1 : -1), a, b, near ? 0.0016 : 0.004), own);
  }
  const h = head(near ? 'partner' : 'other', mood, near);
  h.position.set(...p.head);
  h.rotation.set(...p.turn);
  all.add(h);
  return all;
}
const end: (x: number, y: number, z: number, e: P3, w: P3, more: number) => number = (
  x,
  y,
  z,
  e,
  w,
  more,
) => {
  const [a, b, c] = [w[0] - e[0], w[1] - e[1], w[2] - e[2]];
  const l = Math.hypot(a, b, c);
  // Only near the wrist itself, so that the cut does not run through the rest of the body.
  if (Math.hypot(x - w[0], y - w[1], z - w[2]) > 0.09) return -1;
  return ((x - w[0]) * a + (y - w[1]) * b + (z - w[2]) * c) / l - more;
};
