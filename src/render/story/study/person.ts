import { type BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { patch } from './develop';
import { emblem } from './emblem';
import { type Field, join, limb, noise, type P3, skin } from './flesh';
import { head } from './head';

/** One of the crew, 1.75 m tall, in the ship's suit. z is ahead. The left of the body is +x. */
export interface Pose {
  hip: P3;
  chest: P3;
  neck: P3;
  /** Where the head's middle is, and how it is turned: down, aside, over. */
  head: P3;
  turn: P3;
  /** Of the left and right: shoulder, elbow, wrist, knuckles; hip, knee, ankle, toes. */
  arms: readonly [readonly P3[], readonly P3[]];
  legs: readonly [readonly P3[], readonly P3[]];
}

export const RUN: Pose = {
  hip: [0, 0.94, 0],
  chest: [0.015, 1.25, 0.075],
  neck: [0, 1.455, 0.125],
  head: [0.0, 1.635, 0.195],
  turn: [0.06, -0.22, 0.05],
  arms: [
    [[0.172, 1.395, 0.135], [0.262, 1.145, 0.17], [0.135, 1.225, 0.36], [0.105, 1.27, 0.425]],
    [[-0.178, 1.395, 0.05], [-0.285, 1.165, -0.13], [-0.265, 0.97, 0.05], [-0.26, 0.925, 0.115]],
  ],
  legs: [
    [[0.088, 0.9, -0.02], [0.095, 0.5, -0.12], [0.1, 0.24, -0.46], [0.1, 0.1, -0.41]],
    [[-0.088, 0.9, 0.03], [-0.1, 0.72, 0.42], [-0.095, 0.31, 0.34], [-0.095, 0.25, 0.49]],
  ],
};
/** Running away from us, or seen far off: the same with left and right changed. */
export const RUN2: Pose = (() => {
  const m = (p: P3): P3 => [-p[0], p[1], p[2]];
  const all = (l: readonly P3[]) => l.map(m);
  return {
    ...{ hip: m(RUN.hip), chest: m(RUN.chest), neck: m(RUN.neck), head: m(RUN.head) },
    turn: [0.1, 0.1, 0],
    arms: [all(RUN.arms[1]), all(RUN.arms[0])],
    legs: [all(RUN.legs[1]), all(RUN.legs[0])],
  };
})();

const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** An egg that lies along a line and is wider than it is deep. */
const slab = (a: P3, b: P3, wide: number, deep: number, wide2: number, deep2: number): Field => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const [uy, uz] = [(b[1] - a[1]) / l, (b[2] - a[2]) / l];
  return (x, y, z) => {
    const t = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1]) + (z - a[2]) * (b[2] - a[2])) / (l * l)));
    const [px, py, pz] = [x - a[0] - (b[0] - a[0]) * t, y - a[1] - (b[1] - a[1]) * t, z - a[2] - (b[2] - a[2]) * t];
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
    [slab(add(p.hip, [0, -0.02, -0.005]), add(p.hip, [0, 0.1, 0.012]), 0.158, 0.108, 0.128, 0.088), 0],
    [slab(mix(p.hip, p.chest, 0.25), add(p.chest, [0, -0.02, 0]), 0.122, 0.086, 0.148, 0.104), 0.06],
    [slab(add(p.chest, [0, -0.02, 0.004]), add(p.chest, [0, 0.085, 0.018]), 0.15, 0.108, 0.15, 0.092), 0.05],
    [limb(add(p.neck, [0, -0.035, -0.015]), add(p.neck, [0, 0.03, 0.006]), 0.07, 0.057), 0.07],
  ];
  const wrinkle: Field[] = [folds(mix(p.hip, p.chest, 0.36), [0, 1, 0.1], 0.13, 0.0042, 3)];
  for (const [i, [s, e, w, k]] of (p.arms as readonly (readonly [P3, P3, P3, P3])[]).entries()) {
    parts.push([limb(mix(p.neck, s, 0.35), s, 0.05, 0.055), 0.05]);
    parts.push([limb(s, mix(s, e, 0.4), 0.0585, 0.051), 0.04], [limb(mix(s, e, 0.4), e, 0.051, 0.0405), 0.03]);
    parts.push([limb(e, mix(e, w, 0.32), 0.0405, 0.0425), 0.014], [limb(mix(e, w, 0.32), w, 0.0425, 0.0295), 0.02]);
    wrinkle.push(folds(e, mix(s, e, -1).map((c, j) => e[j]! - s[j]! + 0 * c) as unknown as P3, 0.075, 0.0052, i * 7));
    wrinkle.push(folds(mix(s, p.chest, 0.15), [0.6, 1, 0], 0.085, 0.0042, 20 + i));
    void k;
  }
  for (const [i, [h, k, a]] of (p.legs as readonly (readonly [P3, P3, P3, P3])[]).entries()) {
    parts.push([limb(h, mix(h, k, 0.35), 0.094, 0.084), 0.05], [limb(mix(h, k, 0.35), k, 0.084, 0.058), 0.04]);
    const calf = mix(k, a, 0.3);
    parts.push([limb(k, calf, 0.056, 0.058), 0.03], [limb(calf, a, 0.058, 0.041), 0.03]);
    wrinkle.push(folds(k, add(k, h.map((c) => -c) as unknown as P3), 0.1, 0.006, 40 + i * 3));
    wrinkle.push(folds(add(h, [0, 0.0, 0.05]), [0.2, 1, 0.3], 0.11, 0.0055, 60 + i));
  }
  return (x, y, z) => {
    let d = parts[0]![0](x, y, z);
    for (let i = 1; i < parts.length; i++) d = join(d, parts[i]![0](x, y, z), parts[i]![1] || 0.001);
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
  const inward = new Vector3(-side, -0.25, -0.1).addScaledVector(run, side * run.x + 0.25 * run.y + 0.1 * run.z).normalize();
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
  parts.push([limb(at(0.022, 0.012, -0.03), at(long - 0.012, 0.036, -0.036), 0.0125, 0.0105), 0.014]);
  parts.push([limb(at(long - 0.012, 0.036, -0.036), at(long + 0.012, 0.047, -0.014), 0.0105, 0.0085), 0.005]);
  return (x, y, z) => parts.reduce((d, [f, s]) => join(d, f(x, y, z), s || 0.001), 1);
}

/** The suit: a close, matt knit with a dull sheen, thicker panels at the sides and shoulders, thin seams, one sign. */
function suitMaterial(p: Pose): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: '#2b303c', roughness: 0.62, metalness: 0 });
  const lean = Math.atan2(p.neck[2] - p.hip[2], p.neck[1] - p.hip[1]);
  return patch(m, (s) => {
    Object.assign(s.uniforms, {
      ...{ uSign: { value: emblem('#d9d4c8', '#dc6a2c', 512) }, uChest: { value: new Vector3(...p.chest) }, uLean: { value: lean } },
      ...{ uNeck: { value: new Vector3(...p.neck) }, uHip: { value: new Vector3(...p.hip) } },
      uLimb: { value: [...p.arms, ...p.legs].flatMap((l) => l.slice(0, 3).map((q) => new Vector3(...q))) },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn; varying vec3 vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOwn; varying vec3 vOut; uniform mat3 normalMatrix; uniform sampler2D uSign; uniform vec3 uChest, uNeck, uHip; uniform float uLean; uniform vec3 uLimb[12];
        float seam; float panel;
        void line(float d, float px) { seam = max(seam, 1.0 - smoothstep(0.0011, 0.0011 + px, abs(d))); }
        // How far along a bone, and how far from it.
        vec2 bone(vec3 a, vec3 b) { vec3 u = b - a, w = vOwn - a; float t = dot(w, u) / dot(u, u); return vec2(t, length(w - u * clamp(t, 0.0, 1.0))); }`,
      )
      .replace(
        '#include <color_fragment>',
        `float px = length(fwidth(vOwn)); seam = 0.0; panel = 0.0;
        vec3 q = vOwn - uChest; float cy = q.y * cos(uLean) + q.z * sin(uLean); float cx = q.x;
        float best = 1e3; int near = -1;
        for (int i = 0; i < 4; i++) for (int j = 0; j < 2; j++) { vec2 b = bone(uLimb[i * 3 + j], uLimb[i * 3 + j + 1]); if (b.y < best) { best = b.y; near = i * 2 + j; } }
        bool trunk = vOwn.y > uHip.y - 0.02 && abs(cx) < 0.158 && (near < 0 || best > 0.062 || abs(cx) < 0.115);
        if (trunk) {
          // A yoke over the shoulders, a closing down the front, and panels at the sides.
          float yoke = cy - 0.085 - 0.18 * abs(cx); line(yoke, px); if (yoke > 0.0) panel = 1.0;
          float side = abs(cx) - (0.088 + 0.10 * cy * cy + 0.05 * smoothstep(0.0, -0.3, cy) * 0.0); if (yoke < 0.0) { line(side, px); if (side > 0.0) panel = 1.0; }
          if (vOut.z > 0.0) line(cx - 0.006, px);
          line(cy + 0.235, px); line(cy + 0.262, px);
        } else {
          vec2 b = bone(uLimb[(near / 2) * 3 + near % 2], uLimb[(near / 2) * 3 + near % 2 + 1]);
          float at = near % 2 == 0 ? 0.62 : 0.80; line((b.x - at) * 0.27, px);
          if (near % 2 == 0 && b.x > 0.72) panel = 1.0;
          if (near % 2 == 1 && b.x < 0.16) panel = 1.0;
          line((b.x - (near % 2 == 0 ? 0.72 : 0.16)) * 0.27, px);
        }
        diffuseColor.rgb *= mix(1.0, 0.52, panel);
        float stitch = seam; diffuseColor.rgb *= 1.0 - 0.6 * seam;
        // The sign, stitched on the right breast, where the arms do not cover it.
        vec2 e = (vec2(cx + 0.066, cy - 0.012) / 0.066) + 0.5; vec4 sign_ = vec4(0.0);
        if (vOut.z > 0.1 && e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) { sign_ = texture2D(uSign, vec2(e.x, e.y));
          float thread = 0.8 + 0.3 * sin((vOwn.x + vOwn.y) * 9000.0) * smoothstep(0.0006, 0.0002, px); diffuseColor.rgb = mix(diffuseColor.rgb, sign_.rgb * thread * 0.8, sign_.a); }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.60, 0.42, panel); roughnessFactor = mix(roughnessFactor, 0.8, sign_.a);')
      .replace(
        '#include <normal_fragment_maps>',
        `{ float k = smoothstep(0.0011, 0.0003, px); vec3 r = vOwn * mix(2600.0, 1500.0, panel);
          vec3 g = vec3(cos(r.x + r.y) , cos(r.y - r.z), cos(r.z + r.x)); normal = normalize(normal + normalMatrix * g * 0.10 * k); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ // The nap of the cloth catches light at its edge.
          float edge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
          outgoingLight += reflectedLight.directDiffuse * edge * 1.6; }
        #include <opaque_fragment>`,
      );
  });
}

const box = (points: readonly P3[], pad: number): [P3, P3] => [
  [0, 1, 2].map((i) => Math.min(...points.map((q) => q[i]!)) - pad) as unknown as P3,
  [0, 1, 2].map((i) => Math.max(...points.map((q) => q[i]!)) + pad) as unknown as P3,
];

/** `fine` is the size of the cells its skin is made of; larger for one far off, which also gets no face. */
export function person(p: Pose, fine = 0.0042, near = true): Group {
  const all = new Group();
  const suit = suitMaterial(p);
  const dark = patch(new MeshStandardMaterial({ color: '#14161b', roughness: 0.5 }));
  const own = patch(new MeshStandardMaterial({ color: '#a9744f', roughness: 0.5 }));
  const put = (g: BufferGeometry, m: MeshStandardMaterial) => all.add(new Mesh(g, m));
  const cloth = body(p);
  // Open at the neck, where the collar stands.
  const [low, high] = box([p.hip, p.neck, ...p.arms.flat(), ...p.legs.flat()], 0.17);
  const top = add(p.neck, [0, 0.05, 0.016]);
  put(skin((x, y, z) => {
    const cut = (y - top[1]) * 0.96 - (z - top[2]) * 0.2;
    let d = Math.max(cloth(x, y, z), cut);
    for (const [, e, w] of p.arms as readonly (readonly [P3, P3, P3, P3])[]) d = Math.max(d, end(x, y, z, e, w, 0));
    return d;
  }, low, high, fine), suit);
  const ring: Field = (x, y, z) => {
    const cut = (y - top[1]) * 0.96 - (z - top[2]) * 0.2;
    return Math.hypot(Math.abs(Math.hypot(x - top[0], (z - top[2]) * 0.96) - 0.055) - 0.0, cut) - 0.0062;
  };
  put(skin(ring, add(top, [-0.09, -0.05, -0.09]), add(top, [0.09, 0.05, 0.09]), 0.0018), dark);
  for (const [i, l] of p.legs.entries()) {
    const [a, b] = box([l[2]!, l[3]!, mix(l[2]!, l[1]!, 0.35)], 0.085);
    void i;
    put(skin(boot(l as readonly [P3, P3, P3, P3]), a, b, fine), dark);
  }
  for (const [i, l] of p.arms.entries()) {
    const [a, b] = box([l[2]!, l[3]!], 0.085);
    put(skin(fist(l as readonly [P3, P3, P3, P3], i === 0 ? 1 : -1), a, b, near ? 0.0016 : 0.004), own);
  }
  const h = head(near ? 'partner' : 'other', new Vector3(0.12, 0.02, 1), near);
  h.position.set(...p.head);
  h.rotation.set(...p.turn);
  all.add(h);
  return all;
}
const end: (x: number, y: number, z: number, e: P3, w: P3, more: number) => number = (x, y, z, e, w, more) => {
  const [a, b, c] = [w[0] - e[0], w[1] - e[1], w[2] - e[2]];
  const l = Math.hypot(a, b, c);
  // Only near the wrist itself, so that the cut does not run through the rest of the body.
  if (Math.hypot(x - w[0], y - w[1], z - w[2]) > 0.09) return -1;
  return ((x - w[0]) * a + (y - w[1]) * b + (z - w[2]) * c) / l - more;
};
