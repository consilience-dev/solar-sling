import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  type Data3DTexture,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import volume from './volume.glsl?raw';

/** A study of an asteroid: broken faces, craters down to a metre, and grain down to the pixel. */

export interface RockLook {
  low: Color;
  high: Color;
  dust: Color;
  /** Light in its cracks, or none. */
  vein?: Color;
  metal: number;
  rough: number;
  /** How sharply its faces are broken, 0 to 1, and how many craters. */
  broken: number;
  craters: number;
}

const fract = (x: number) => x - Math.floor(x);
function noise(seed: number) {
  const hash = (x: number, y: number, z: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  return (x: number, y: number, z: number) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const [u, v, w] = [s(fract(x)), s(fract(y)), s(fract(z))];
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const row = (dy: number, dz: number) =>
      mix(hash(i, j + dy, k + dz), hash(i + 1, j + dy, k + dz), u);
    return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
  };
}

export function rockGeometry(seed: string, fine: number, look: RockLook): BufferGeometry {
  const rng = makeRng(derive(0, seed));
  const n = noise(rng.int(1, 1e9));
  const way = () => new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
  const g = new SphereGeometry(1, fine, Math.round(fine * 0.6));
  const at = g.getAttribute('position');
  const stretch = new Vector3(rng.range(1.15, 1.45), rng.range(0.75, 0.95), rng.range(0.85, 1.1));
  // Broken faces: the ball is cut by planes, a few large ones first.
  const cuts = Array.from({ length: 34 }, (_, i) => ({
    way: way(),
    at: i < 9 ? rng.range(0.72, 0.9) : rng.range(0.86, 1.0),
  }));
  const holes = Array.from({ length: look.craters }, (_, i) => ({
    way: way(),
    r: Math.min(0.5, 0.045 / (0.03 + (0.9 * (i + 1)) / look.craters) ** 1.05) * rng.range(0.7, 1.2),
    deep: rng.range(0.14, 0.26),
  }));
  const p = new Vector3();
  const colors = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).normalize();
    const lump = n(p.x * 1.7, p.y * 1.7, p.z * 1.7) * 0.16;
    let r = 1.06 + lump;
    const rag = 0.03 * n(p.x * 6, p.y * 6, p.z * 6) + 0.012 * n(p.x * 17, p.y * 17, p.z * 17);
    let edge = 9;
    for (const c of cuts) {
      const d = p.dot(c.way);
      if (d <= 0.2) continue;
      const cut = (c.at + rag) / d;
      edge = Math.min(edge, Math.abs(cut - r));
      if (cut < r) r += (cut - r) * look.broken;
    }
    let hollow = 0;
    for (const c of holes) {
      const d = Math.acos(Math.min(1, Math.max(-1, p.dot(c.way)))) / c.r;
      if (d > 1.7) continue;
      const wob = d * (1 + 0.16 * n(p.x * 9 + c.r * 90, p.y * 9, p.z * 9));
      const bowl = wob < 1 ? c.deep * (wob * wob - 1) : 0;
      const lip = 0.32 * c.deep * Math.exp(-(((wob - 1) / 0.2) ** 2));
      r += (bowl + lip) * c.r;
      hollow = Math.min(hollow, (bowl / c.deep) * Math.min(1, c.r * 9));
    }
    let [f, a, ridge] = [7, 0.03, 0];
    for (let k = 0; k < 6; k++) {
      const v = n(p.x * f + k * 9, p.y * f, p.z * f);
      ridge += a * (0.55 - Math.abs(v));
      f *= 2.1;
      a *= 0.54;
    }
    r += ridge;
    p.multiplyScalar(r).multiply(stretch);
    at.setXYZ(i, p.x, p.y, p.z);
    // Height for the colour, hollows for the dust, and how near a broken edge is.
    colors.set([Math.min(1, Math.max(0, 0.5 + ridge * 16)), -hollow, Math.exp(-edge * 26)], i * 3);
  }
  g.setAttribute('aRock', new BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function rockMaterial(look: RockLook): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: look.rough, metalness: look.metal });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uLow: { value: look.low },
      uHigh: { value: look.high },
      uDust: { value: look.dust },
      uVein: { value: look.vein ?? new Color(0, 0, 0) },
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aRock; varying vec3 vRock; varying vec3 vOwn;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRock = aRock; vOwn = position;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uLow, uHigh, uDust, uVein; varying vec3 vRock; varying vec3 vOwn; uniform mat3 normalMatrix;
        float rh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float rn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(rh(i), rh(i + vec3(1,0,0)), f.x), mix(rh(i + vec3(0,1,0)), rh(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(rh(i + vec3(0,0,1)), rh(i + vec3(1,0,1)), f.x), mix(rh(i + vec3(0,1,1)), rh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float gFoot; float grit(vec3 p) { float s = 0.0, a = 0.5, f = 34.0;
          for (int i = 0; i < 6; i++) { s += a * (0.5 * abs(rn(p * f) * 2.0 - 1.0) + 0.5 * rn(p * f * 1.37 + 5.0) - 0.5) * (1.0 - smoothstep(0.2, 0.6, f * gFoot)); f *= 2.17; a *= 0.7; } return s; }`,
      )
      .replace(
        '#include <color_fragment>',
        `gFoot = length(fwidth(vOwn)); float gGrit = grit(vOwn);
        float gStain = rn(vOwn * 2.3) * 0.6 + rn(vOwn * 7.0) * 0.4;
        vec3 rock = mix(uLow, uHigh, clamp(0.55 * vRock.x + 0.7 * gStain - 0.15 + 0.9 * gGrit, 0.0, 1.0));
        rock = mix(rock, uDust, clamp(vRock.y * 0.75 + 0.2 * gStain * vRock.y, 0.0, 0.8));
        rock *= 1.0 + 0.7 * vRock.z * smoothstep(-0.1, 0.2, gGrit);
        diffuseColor.rgb = rock;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{ // The slope of the grain, taken in the rock's own space, so that it does not break up into blocks.
          float e = max(0.0006, 0.6 * length(fwidth(vOwn)));
          vec3 slope = vec3(grit(vOwn + vec3(e, 0, 0)), grit(vOwn + vec3(0, e, 0)), grit(vOwn + vec3(0, 0, e))) - gGrit;
          slope = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)) * slope.x + normalize(normalMatrix * vec3(0.0, 1.0, 0.0)) * slope.y + normalize(normalMatrix * vec3(0.0, 0.0, 1.0)) * slope.z;
          slope *= 0.0085 / e;
          normal = normalize(normal - (slope - normal * dot(slope, normal))); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `{ vec3 bent = vOwn + 0.05 * vec3(rn(vOwn * 9.0), rn(vOwn * 9.0 + 5.0), rn(vOwn * 23.0)); float a = min(abs(rn(bent * 3.1) - 0.5), 1.3 * abs(rn(bent * 5.3 + 4.0) - 0.5));
          float vein = (pow(1.0 - smoothstep(0.0, 0.016, a), 2.0) + 0.1 * pow(1.0 - smoothstep(0.0, 0.07, a), 2.0)) * smoothstep(0.4, 0.62, rn(vOwn * 1.6 + 9.0));
          totalEmissiveRadiance += uVein * vein * (0.5 + 1.2 * rn(vOwn * 60.0)); }`,
      );
  };
  return m;
}

export function rock(seed: string, fine: number, look: RockLook): Mesh {
  const mesh = new Mesh(rockGeometry(seed, fine, look), rockMaterial(look));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The two noises of the shader above, read from a block made beforehand: one read has the grain and its slope too. */
const QUICK = `uniform vec3 uLow, uHigh, uDust; varying vec3 vRock; varying vec3 vOwn; uniform mat3 normalMatrix;
  ${volume.slice(0, volume.indexOf('float n1T'))}
  // Its slope in x to z, and its height.
  vec4 grit(vec3 p, float foot) {
    vec4 s = vec4(0.0); float a = 0.5, f = 34.0;
    for (int i = 0; i < 6; i++) {
      vec4 v = gradT(p * f, f * foot);
      s += a * vec4(v.xyz * f, 1.0) * (sign(v.w) * 0.85 + 0.45) * vec4(vec3(1.0), v.w);
      f *= 2.17; a *= 0.7;
    }
    return s - vec4(0.0, 0.0, 0.0, 0.35);
  }`;

/** The stone of the picture for a rock that moves: the same look for a tenth of the sums. It has no lit cracks. */
export function quickRockMaterial(look: RockLook, noise: Data3DTexture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: look.rough, metalness: look.metal });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      ...{ uLow: { value: look.low }, uHigh: { value: look.high }, uDust: { value: look.dust } },
      uNoise: { value: noise },
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aRock; varying vec3 vRock; varying vec3 vOwn;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRock = aRock; vOwn = position;',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${QUICK}`)
      .replace(
        '#include <color_fragment>',
        `vec4 gGrit = grit(vOwn, 0.6 * length(fwidth(vOwn)));
        float gStain = 0.5 + 0.55 * gradT(vOwn * 2.3, 0.0).w + 0.4 * gradT(vOwn * 7.0, 0.0).w;
        vec3 rock = mix(uLow, uHigh, clamp(0.55 * vRock.x + 0.7 * gStain - 0.15 + 0.9 * gGrit.w, 0.0, 1.0));
        rock = mix(rock, uDust, clamp(vRock.y * 0.75 + 0.2 * gStain * vRock.y, 0.0, 0.8));
        rock *= 1.0 + 0.7 * vRock.z * smoothstep(-0.1, 0.2, gGrit.w);
        diffuseColor.rgb = rock;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{ vec3 slope = normalMatrix * gGrit.xyz * 0.0085 / max(length(normalMatrix[0]), 1e-6);
          normal = normalize(normal - (slope - normal * dot(slope, normal))); }`,
      );
  };
  return m;
}
