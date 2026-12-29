import {
  type Data3DTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { BEAM_WAY, CUT_FACE, cutPoint, cutTime, PIECES, PROPOSED, pieceOf, WHEN } from './script';

/**
 * Liquid metal along the cut. Where the beam has gone the two edges are joined by strings of metal at first. They are
 * drawn thin, snap, and shrink back to a drop on each side. Gobs of it sail away. All of
 * it follows from the time alone.
 */
const TUNING = {
  strings: { many: 40, wide: [0.025, 0.06], snaps: [0.5, 5], stays: 0.22 },
  gobs: { many: 190, size: [0.012, 0.062], speed: [0.35, 4.2] },
  /** Rings along a string, and corners round it. */
  rings: 18,
  round: 8,
  /** How far from the middle of the cut its edges are, and how deep they have sunk. */
  lips: [0.5, 0.8],
  sunk: [0.06, 0.26],
  /** How often the pattern of its skin repeats in a unit. */
  marks: 0.9,
  /** How far below the first edge the far side of the ship lies along the beam. */
  through: 2.9,
} as const;

/**
 * In space metal cools only by shining, so its heat falls as one over the cube root of time: thin sheet is dark after
 * seconds, a thick beam glows dull red for minutes. `quick` is how thin it is.
 */
export const COOLS = `float cooled(float age, float quick) { return clamp((pow(1.0 + age * quick, -0.3333) - 0.40) / 0.60, 0.0, 1.0); }`;
/** Hot metal by its heat, 0 to 1: dark red over most of it, orange, and white-yellow only where it is deepest. */
export const EMBERS = `vec3 embers(float h) {
  return (mix(vec3(0.40, 0.013, 0.0), vec3(2.2, 0.40, 0.035), smoothstep(0.12, 0.6, h)) + vec3(4.0, 3.0, 1.4) * smoothstep(0.7, 1.15, h)) * smoothstep(0.02, 0.22, h);
}`;

/**
 * Molten steel, as in the clip of the beam that PG liked. `t` is its heat, 0 to 1: white and yellow while it flows, then
 * a dark skin whose cracks show the light from below, then blue and straw. `ink` is what it does to the metal's own colour.
 */
export const MOLTEN = `
uniform sampler2D tMarks;
vec3 glows(float h) { h = max(h, 0.0); return vec3(1.0, 0.43 * pow(h, 3.4), 0.17 * pow(h, 11.0)) * (pow(h, 4.8) * 4.8); }
vec4 marksAt(vec3 place, vec3 face) {
  vec3 w = pow(abs(face) + 0.001, vec3(6.0)); w /= w.x + w.y + w.z; vec3 p = place * ${TUNING.marks.toFixed(3)};
  return texture(tMarks, p.zy) * w.x + texture(tMarks, p.xz + 0.37) * w.y + texture(tMarks, p.xy + 0.71) * w.z;
}
vec3 molten(float t, vec4 m, float facing, out float skin) {
  facing = clamp(facing, 0.001, 1.0);
  float h = t - pow(1.0 - facing, 1.6) * 0.2 * smoothstep(0.55, 0.9, t) - (0.6 - m.b) * 0.5 * smoothstep(0.6, 0.95, t);
  skin = 1.0 - smoothstep(0.6, 0.86, h + (m.b - 0.5) * 0.22 + (m.a - 0.5) * 0.2);
  float crack = max(m.r, m.g * 0.55), inner = min(h + skin * smoothstep(0.2, 0.28, t) * 0.12 + 0.1, 1.06);
  vec3 e = glows(h) * mix(1.0, 0.22, skin) + glows(inner) * mix(1.0, crack, skin) * skin * 1.3;
  return e * mix(0.42, 1.05, pow(facing, 0.8)) * (0.62 + 0.72 * m.b) * smoothstep(0.12, 0.3, t);
}
/** Heat leaves straw, then blue, then black on steel. */
vec3 tempered(vec3 light, float t) {
  float straw = smoothstep(0.06, 0.12, t) * (1.0 - smoothstep(0.12, 0.18, t)), blue = smoothstep(0.12, 0.18, t) * (1.0 - smoothstep(0.2, 0.32, t));
  return light * mix(vec3(1.0), vec3(1.0, 0.75, 0.42), 0.6 * straw) * mix(vec3(1.0), vec3(0.34, 0.42, 0.75), 0.75 * blue) * (1.0 - 0.85 * smoothstep(0.2, 0.38, t));
}`;

interface Drop {
  /** Where it stands, where it bends, and where its tip is. */
  root: Vector3;
  bend: Vector3;
  tip: Vector3;
  when: number;
  snaps: number;
  wide: number;
  /** 0: hangs on the edge. 1: a gob that flies, `bend` a second. */
  flies: number;
  seed: number;
  piece: number;
}
export function drops(): Drop[] {
  const rng = makeRng(derive(0, 'attack-melt'));
  const all: Drop[] = [];
  const { strings, gobs, lips, sunk } = TUNING;
  const lip = (u: number, side: number, below: boolean) => {
    const p = cutPoint(u).addScaledVector(CUT_FACE, side * rng.range(...lips));
    const deep = rng.range(...sunk);
    return below
      ? p.addScaledVector(BEAM_WAY, TUNING.through - deep)
      : p.addScaledVector(BEAM_WAY, deep);
  };
  const add = (d: Omit<Drop, 'seed' | 'piece'>, at: Vector3) =>
    all.push({ ...d, seed: rng.float(), piece: pieceOf(at.x, at.y, at.z, 0.5) });
  const some = (k: number) =>
    new Vector3(rng.normal(), rng.normal(), rng.normal()).multiplyScalar(k);
  for (let i = 0; i < strings.many; i++) {
    // They stand in groups, as the metal is thicker over a frame.
    const u = Math.min(
      0.99,
      Math.max(0.01, (Math.floor(rng.float() * 15) + 0.5) / 15 + rng.normal() * 0.012),
    );
    const below = rng.float() < 0.25;
    const [a, b] = [lip(u, -1, below), lip(u + rng.normal() * 0.012, 1, below)];
    const meet = a.clone().lerp(b, rng.range(0.3, 0.7)).add(some(0.05));
    // The gas from inside blows them outward.
    meet.addScaledVector(BEAM_WAY, (below ? 1 : -1) * rng.range(-0.05, 0.3));
    const stays = rng.float() < strings.stays;
    const from = { when: cutTime(u) + rng.range(0.02, 0.2), flies: 0, tip: meet };
    const snaps = stays ? 1e3 : rng.range(...strings.snaps);
    for (const root of [a, b])
      add(
        {
          ...{ ...from, snaps, root, wide: rng.range(...strings.wide) },
          bend: root.clone().lerp(meet, 0.55).addScaledVector(BEAM_WAY, rng.range(-0.05, 0.12)),
        },
        a,
      );
  }
  for (let i = 0; i < gobs.many; i++) {
    const u = rng.float();
    const root = cutPoint(u).addScaledVector(CUT_FACE, rng.range(-0.3, 0.3));
    const wide = gobs.size[0] + (gobs.size[1] - gobs.size[0]) * rng.float() ** 2.2;
    // Large ones are slow.
    const fast = rng.range(...gobs.speed) * (1.25 - wide / gobs.size[1]);
    const go = BEAM_WAY.clone().negate().add(some(0.42)).normalize().multiplyScalar(fast);
    add(
      { root, bend: go, tip: some(1).normalize(), when: cutTime(u), snaps: 0, wide, flies: 1 },
      root,
    );
  }
  return all;
}

const VERTEX = `
  attribute vec4 iRoot, iBend, iTip, iLook;
  uniform mat4 uPieces[${PIECES.length}]; uniform float uT;
  varying float vHeat; varying vec3 vMelt;
  ${COOLS}
  vec3 mAt; vec3 mFace;
  void drop() {
    float t = position.x, turn = position.y, age = uT - iRoot.w, seed = iLook.z, wide = iTip.w;
    mFace = vec3(0.0, 0.0, 1.0); vHeat = 0.0; vMelt = vec3(0.0);
    if (age < 0.0 || uT > ${(WHEN.blast + 0.05).toFixed(3)}) { mAt = vec3(0.0); return; }
    vec3 mid, way; float r;
    if (iLook.x > 0.5) {
      // A gob: it wobbles, long and flat by turns, until it is cold.
      float soft = exp(-age * 0.7), beat = sin(age * (5.0 + 9.0 * seed) + seed * 40.0) * 0.45 * soft + 0.35 * seed;
      vec3 spin = iTip.xyz; float a = age * (0.5 + 2.5 * seed); way = normalize(spin * cos(a) + cross(spin, normalize(iBend.xyz)) * sin(a) + 1e-4);
      float long1 = wide * exp(beat); r = wide * exp(-0.5 * beat) * sqrt(max(0.0, 4.0 * t * (1.0 - t))) * (1.0 + 0.22 * sin(turn * 2.0 + seed * 9.0 + t * 5.0));
      mid = iRoot.xyz + iBend.xyz * age + way * (t * 2.0 - 1.0) * long1;
      vHeat = 1.15 * cooled(age, 0.05 / wide);
    } else {
      float grown = smoothstep(0.0, 0.7, age), thin = clamp(age / max(iBend.w, 0.01), 0.0, 1.0), late = age - iBend.w, snapped = step(0.0, late);
      // Once it has snapped it springs back, and most of it gathers in a drop at its tip.
      float back = snapped * (iBend.w > 0.0 ? (1.0 - exp(-late * 2.6)) : 0.0);
      float k = t * (1.0 - back) * mix(iBend.w > 0.0 ? 1.0 : 0.25, 1.0, grown);
      vec3 a = iRoot.xyz, b = iBend.xyz, c = iTip.xyz; mid = mix(mix(a, b, k), mix(b, c, k), k); way = normalize(mix(b - a, c - b, k) + 1e-4);
      float neck = mix(0.45, iBend.w > 100.0 ? 0.30 : 0.10, sqrt(thin)), body = mix(1.15, neck, 1.0 - pow(1.0 - t, 2.2));
      float bead = snapped * (iBend.w > 0.0 ? 0.6 : 0.2) * exp(-pow((1.0 - t) * 5.0 - 0.8, 2.0) * 1.6);
      r = wide * (body + bead + 0.10 * sin(t * 17.0 + seed * 30.0) * (1.0 - t) + 0.12 * sin(turn * 2.0 + t * 7.0 + seed * 20.0)) * (snapped > 0.5 ? sqrt(clamp((1.0 - t) * 9.0, 0.0, 1.0)) * smoothstep(1.4, 0.5, late) : 1.0);
      // The tip is thin and dark soon. The root is fed by the hot edge it hangs on.
      vHeat = max(cooled(age, 0.4 + 2.2 * seed) * (1.2 - 0.6 * t + 0.6 * bead), 0.95 * pow(1.0 - t, 1.3) * cooled(age, 0.12 + 0.3 * seed));
    }
    vec3 x = normalize(cross(way, abs(way.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), y = cross(way, x);
    vec3 out1 = x * cos(turn) + y * sin(turn);
    vMelt = mid + out1 * r; mat4 m = uPieces[int(iLook.y + 0.5)];
    // Its ends are round.
    float cap = iLook.x > 0.5 ? (t * 2.0 - 1.0) : smoothstep(0.85, 1.0, t) * step(iBend.w, age);
    mAt = (m * vec4(vMelt, 1.0)).xyz; mFace = mat3(m) * normalize(out1 * sqrt(max(0.02, 1.0 - cap * cap)) + way * cap);
  }`;

/** All the liquid metal of the cut, as one mesh. */
export function moltenMetal(uniforms: {
  uT: { value: number };
  uPieces: { value: Matrix4[] };
  tGrain: { value: Data3DTexture };
}): Mesh {
  const { rings, round } = TUNING;
  const g = new InstancedBufferGeometry();
  const p: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++)
    for (let k = 0; k <= round; k++) p.push(i / rings, (k / round) * Math.PI * 2, 0);
  for (let i = 0; i < rings; i++)
    for (let k = 0; k < round; k++) {
      const a = i * (round + 1) + k;
      index.push(a, a + 1, a + round + 1, a + 1, a + round + 2, a + round + 1);
    }
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(p.length).fill(1), 3));
  g.setIndex(index);
  const all = drops();
  g.instanceCount = all.length;
  const set = (name: string, of: (d: Drop) => number[]) =>
    g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(all.flatMap(of)), 4));
  set('iRoot', (d) => [...d.root.toArray(), d.when]);
  set('iBend', (d) => [...d.bend.toArray(), d.snaps]);
  set('iTip', (d) => [...d.tip.toArray(), d.wide]);
  set('iLook', (d) => [d.flies, d.piece, d.seed, 0]);
  const m = new MeshStandardMaterial({ color: '#1b1a19', metalness: 0.75, roughness: 0.5 });
  m.side = DoubleSide;
  m.customProgramCacheKey = () => 'liquid metal';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace('#include <beginnormal_vertex>', 'drop(); vec3 objectNormal = mFace;')
      .replace('#include <begin_vertex>', 'vec3 transformed = mAt;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform highp sampler3D tGrain; varying float vHeat; varying vec3 vMelt;\n${EMBERS}\n${MOLTEN}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Fine dark scales form on it as it cools.
        float scale1 = texture(tGrain, vMelt * 0.7).r * 0.6 + texture(tGrain, vMelt * 1.6).r * 0.4;
        ${PROPOSED.pours ? 'float skin; outgoingLight = min(outgoingLight, vec3(1.0)) * (1.0 - smoothstep(0.7, 1.0, vHeat)) + molten(0.25 + 0.8 * vHeat, marksAt(vMelt, vec3(0.6, 0.6, 0.5)), abs(dot(normal, normalize(vViewPosition))), skin); if (false)' : ''}
        outgoingLight = min(outgoingLight, vec3(1.5)) + embers(clamp(vHeat * 1.1 * (1.0 - 0.3 * scale1) * (0.38 + 0.66 * pow(abs(dot(normal, normalize(vViewPosition))), 1.4)), 0.0, 1.25)) * 1.5;
        #include <opaque_fragment>`,
      );
  };
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
