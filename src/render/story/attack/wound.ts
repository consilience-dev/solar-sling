import {
  type BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  Group,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  type MeshStandardMaterial,
  ShaderMaterial,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { warship } from '../study/warship';
import { CUT, CUT_FACE, CUT_RUN, PIECES, pieceOf, piecePose, shade, TANK, WHEN } from './script';
import { weld } from './weld';

/** The home ship as something that can be cut, broken and blown to its plates, all from the time alone. */

const n = (x: number) => x.toFixed(4);
const vec = (p: Vector3) => `vec3(${p.toArray().map(n).join(', ')})`;

/** Moves each bit of the ship. Must be the same for its look, its lamps and its shadow. */
const VERTEX = `
  attribute vec4 aBit; attribute float aPiece;
  uniform mat4 uPieces[${PIECES.length}]; uniform float uT;
  vec3 brk(vec3 p) { return fract(sin(vec3(dot(p, vec3(12.99, 78.23, 37.72)), dot(p, vec3(39.35, 11.14, 83.16)), dot(p, vec3(73.16, 52.24, 9.15)))) * 43758.5453); }
  mat3 bTurn; vec3 bShift; float bLoose;
  void bReady() {
    vec3 c = aBit.xyz; bool frame = aBit.w > 1.5; float lot = frame ? aBit.w - 2.0 : aBit.w;
    vec3 r = brk(c + 0.31), s = brk(c * 1.7 + 4.0) * 2.0 - 1.0;
    float when = 1e9; vec3 go = vec3(0.0); float spin = 1.0;
    // Slabs that the beam passes close by jump off, away from the cut.
    float off = dot(c - ${vec(CUT.from)}, ${vec(CUT_FACE)}), u = dot(c - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    if (!frame && u > -0.03 && u < 1.03 && abs(off) < 0.95 && lot > 0.35) {
      when = ${n(WHEN.sweep)} + u * ${n(WHEN.sweepEnd - WHEN.sweep)} + 0.03 + 0.5 * r.x * r.x;
      vec3 out0 = normalize(vec3(c.x - (c.x < -2.45 ? -4.4 : c.x > 2.6 ? 3.9 : 0.0), c.y + 0.1, 0.0) + 0.001);
      go = out0 * (0.7 + 3.4 * r.y * r.y) + s * 0.6; spin = 1.6;
    }
    // Where the ship gives way, plates come loose slowly.
    float gap = min(abs(c.z + 5.6), abs(c.z - 7.4)); float at = c.z < 1.0 ? ${n(WHEN.breakFore)} : ${n(WHEN.breakAft)};
    if (when > 1e8 && gap < 1.5 && lot > 0.45 + 0.3 * gap) { when = at + 2.0 * r.x; go = vec3(c.xy * 0.12, 0.0) + s * 0.35; spin = 0.7; }
    // The blast throws out all that is near it, and tears plates from the rest.
    vec3 way = c - ${vec(TANK)}; float far = length(way); way /= max(far, 0.01);
    float reach = frame ? 7.5 : 17.0; float k = clamp(far / reach, 0.0, 1.0);
    if (aPiece < 4.5 && uT > ${n(WHEN.blast)} && lot > smoothstep(0.35, 1.0, k) * 0.96 && k < 1.0) {
      float t0 = ${n(WHEN.blast)} + far * 0.012;
      if (when > t0 || uT - when < 0.0) { when = t0; go = vec3(0.0); }
      float hard = mix(15.0, 2.2, sqrt(k)) * (0.35 + 1.1 * r.y * r.y);
      go += (way + s * 0.35) * hard * step(t0, uT); spin = mix(2.6, 0.8, k);
      when = t0;
    }
    float age = max(0.0, uT - when); bLoose = step(1e-4, age);
    vec3 axis = normalize(s + 0.01); float a = age * spin * (0.4 + 2.2 * r.z); float ca = cos(a), sa = sin(a), oc = 1.0 - ca;
    bTurn = mat3(oc * axis.x * axis.x + ca, oc * axis.x * axis.y + axis.z * sa, oc * axis.z * axis.x - axis.y * sa,
      oc * axis.x * axis.y - axis.z * sa, oc * axis.y * axis.y + ca, oc * axis.y * axis.z + axis.x * sa,
      oc * axis.z * axis.x + axis.y * sa, oc * axis.y * axis.z - axis.x * sa, oc * axis.z * axis.z + ca);
    mat4 m = uPieces[int(aPiece + 0.5)];
    bShift = (m * vec4(c + go * age, 1.0)).xyz - mat3(m) * (bTurn * c); bTurn = mat3(m) * bTurn;
  }`;
/** How open the ship is at a place at rest: 0 in the middle of the cut, 1 at its edge. */
const OPEN = `
  uniform float uT; varying float vLoose;
  float openAt(vec3 p, float rough) {
    float u = dot(p - ${vec(CUT.from)}, ${vec(CUT_RUN)});
    if (u < -0.02 || u > 1.02) return 99.0;
    float age = uT - (${n(WHEN.sweep)} + max(u, 0.0) * ${n(WHEN.sweepEnd - WHEN.sweep)});
    if (u < 0.03) age = uT - ${n(WHEN.pierce)};
    if (age < 0.0) return 99.0;
    float wide = ${n(CUT.width)} * (0.25 + 0.75 * smoothstep(0.0, 0.5, age)) * (0.7 + 0.8 * rough);
    float end = u < 0.0 ? -u : max(0.0, u - 1.0);
    return length(vec2(dot(p - ${vec(CUT.from)}, ${vec(CUT_FACE)}), end * 17.0)) / wide;
  }
  float cutAge(vec3 p) { return uT - (${n(WHEN.sweep)} + clamp(dot(p - ${vec(CUT.from)}, ${vec(CUT_RUN)}), 0.0, 1.0) * ${n(WHEN.sweepEnd - WHEN.sweep)}); }`;

export interface Wound {
  uT: { value: number };
  uPieces: { value: Matrix4[] };
  uShade: { value: number };
}

function breakable(m: MeshStandardMaterial, uniforms: Wound): void {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.side = DoubleSide;
  m.customProgramCacheKey = () => `${key} wound`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}\nvarying float vLoose;`)
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nbReady(); vLoose = bLoose; objectNormal = bTurn * objectNormal;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = bTurn * position + bShift;',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uShade;\n${OPEN}`)
      .replace(
        'if (gTorn < 0.62) discard;',
        `float gCut = openAt(vShip, pf(vShip * 2.6)); float gHot = 1.0;
        if (gCut < 60.0) { gHot = exp(-max(0.0, cutAge(vShip)) * 0.34); gTorn = min(gTorn, 0.62 * gCut); }
        if (gTorn < 0.62) discard;`,
      )
      .replace('* ember * ember * 1.6;', '* ember * ember * 2.6 * gHot;')
      .replace(
        '#include <opaque_fragment>',
        `// The inside, seen through a tear: decks, and fire behind them that dies as the air runs out.
        if (!gl_FrontFacing && vLoose < 0.5 && uT > ${n(WHEN.pierce)}) {
          float burn = smoothstep(${n(WHEN.pierce)}, ${n(WHEN.pierce + 1)}, uT) * (1.0 - smoothstep(${n(WHEN.blast + 1)}, ${n(WHEN.blast + 8)}, uT));
          float deck = smoothstep(0.30, 0.36, abs(fract(vShip.y * 2.2) - 0.5));
          float blaze = pf(vShip * 1.3 + vec3(0.0, 0.0, uT * 0.7));
          outgoingLight = outgoingLight * 0.35 + vec3(2.6, 0.62, 0.09) * burn * smoothstep(0.42, 0.85, blaze) * 1.7 * (1.0 - 0.85 * deck) * mix(1.0, 0.25, smoothstep(24.0, 31.0, uT));
        }
        #include <opaque_fragment>`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        { // The claw comes between the ship and the sun: its shadow runs along the ship.
          float edge = smoothstep(-0.12, 0.12, uShade * 1.24 - 0.12 - (vShip.z * -0.022 + 0.5 + 0.05 * sin(vShip.x)));
          float k = 1.0 - 0.94 * edge; reflectedLight.directDiffuse *= k; reflectedLight.directSpecular *= k; }`,
      );
  };
}

/** All that shines on the ship: windows, lines, engines. They flash when the beam comes, and go out behind it. */
function lamps(uniforms: Wound): ShaderMaterial {
  return new ShaderMaterial({
    ...{ glslVersion: GLSL3, uniforms: { ...uniforms }, side: DoubleSide },
    vertexShader: `${VERTEX.replaceAll('attribute', 'in')} in vec3 color; out vec3 vLight; out vec3 vShip; out float vLoose;
      void main() {
        bReady(); vShip = position; vLoose = bLoose; vec3 c = aBit.xyz; float lot = fract(aBit.w * 7.31);
        float engine = step(8.0, color.b);
        float u = clamp((6.4 - c.z) / 15.9, 0.0, 1.0); float at = ${n(WHEN.sweep)} + u * ${n(WHEN.sweepEnd - WHEN.sweep)};
        float age = uT - at;
        // A line of windows goes white as the beam runs past inside.
        float flash = exp(-abs(age) * 7.0) * step(0.4, lot) * step(${n(WHEN.pierce)}, uT) + 1.5 * exp(-pow((uT - ${n(WHEN.pierce + 0.12)} - 0.02 * abs(c.z - 6.4)) * 14.0, 2.0)) * step(abs(c.z - 6.0), 5.0);
        float side = c.x > 2.6 ? 2.2 : 0.0;
        float dies = min(at + 0.2 + 1.6 * lot * lot + side, c.z < -5.6 ? ${n(WHEN.blast + 4)} + lot * ${n(WHEN.dark - WHEN.blast - 4)} : ${n(WHEN.breakAft)} + 3.0 * lot);
        if (c.z < -7.0) dies = ${n(WHEN.blast + 3)} + lot * ${n(WHEN.dark - WHEN.blast - 3)};
        float flick = step(0.5, fract(sin(floor(uT * 11.0) * 91.7 + lot * 77.0) * 4375.5));
        float on = uT < dies - 0.9 ? 1.0 : uT < dies ? flick : 0.0;
        // The shield draws on the lamps while it holds.
        on *= 1.0 - 0.45 * step(${n(WHEN.beam)}, uT) * flick * step(lot, 0.6) * step(uT, ${n(WHEN.pierce)});
        if (engine > 0.5) { on = 1.0 - smoothstep(${n(WHEN.pierce)}, ${n(WHEN.pierce + 1.4)}, uT) * (0.6 + 0.4 * flick); on *= step(uT, ${n(WHEN.pierce + 2)}); flash = 0.0; }
        on *= 1.0 - bLoose;
        vLight = color * on * (1.0 + 2.0 * flash) + vec3(9.0, 8.0, 7.0) * flash;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(bTurn * position + bShift, 1.0);
      }`,
    fragmentShader: `${OPEN.replaceAll('varying', 'in')} in vec3 vLight; in vec3 vShip; out vec4 outColor;
      void main() { if (openAt(vShip, 0.5) < 1.0) discard; outColor = vec4(vLight + 0.004, 1.0); }`,
  });
}

function shadow(uniforms: Wound): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ side: DoubleSide });
  m.customProgramCacheKey = () => 'wound shadow';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX}`)
      .replace(
        '#include <begin_vertex>',
        'bReady(); vec3 transformed = bTurn * position + bShift;',
      );
  };
  return m;
}

/** Decks, beams and pipes inside, which show where the ship breaks. */
function guts(): Mesh {
  const rng = makeRng(derive(0, 'attack-guts'));
  const f = new Faces(false);
  const up = new Vector3(0, 1, 0);
  const hulls = [
    { x: 0, y: 0, w: 1.5, h: 1.05, at: [-5.6, 7.4] },
    { x: -4.35, y: -0.55, w: 1.45, h: 0.95, at: [7.4] },
    { x: 3.9, y: -0.2, w: 0.85, h: 0.65, at: [7.4] },
  ];
  for (const { x, y, w, h, at } of hulls)
    for (const z of at) {
      for (let i = 0; i < 70; i++) {
        const back = rng.range(-1.6, 1.6);
        const [px, py] = [x + rng.range(-w, w), y + rng.range(-h, h) * 0.95];
        const long = rng.range(0.4, 1.7);
        const from = new Vector3(px, py, z + back - long / 2);
        const to = from.clone().add(new Vector3(rng.normal() * 0.12, rng.normal() * 0.12, long));
        strut(from, to, rng.range(0.018, 0.06), f, rng.range(0.3, 1));
      }
      // Decks end in ragged edges.
      for (let d = 0; d < 5; d++)
        for (let k = 0; k < 9; k++) {
          const py = y - h + ((d + 0.5) / 5) * 2 * h;
          const wide = w * (0.98 - 0.3 * Math.abs((py - y) / h));
          const [x0, x1] = [x - wide + (k / 9) * 2 * wide, x - wide + ((k + 0.94) / 9) * 2 * wide];
          for (const s of [-1, 1]) {
            const [z0, z1] = [z + s * rng.range(0.05, 0.9), z + s * 2.2];
            const q = [
              new Vector3(x0, py, z0),
              new Vector3(x1, py, z0 + rng.range(-0.15, 0.15)),
              new Vector3(x1, py, z1),
              new Vector3(x0, py, z1),
            ];
            f.slab(q, up, 0.05, 0.01, rng.range(0.4, 0.9));
          }
        }
    }
  const m = plating({ color: '#6a6660', cell: 0.35, wear: 0.8, metal: 0.6 });
  m.vertexColors = true;
  return new Mesh(f.done(), m);
}

function parts(g: BufferGeometry): void {
  const bit = g.getAttribute('aBit');
  const piece = new Float32Array(bit.count);
  for (let i = 0; i < bit.count; i++)
    piece[i] = pieceOf(bit.getX(i), bit.getY(i), bit.getZ(i), bit.getW(i) % 1);
  g.setAttribute('aPiece', new Float32BufferAttribute(piece, 1));
}

export interface HomeShip {
  group: Group;
  uniforms: Wound;
  triangles: number;
  update(t: number): void;
}
export function breakableShip(): HomeShip {
  const uniforms: Wound = {
    uT: { value: 0 },
    uPieces: { value: PIECES.map(() => new Matrix4()) },
    uShade: { value: 0 },
  };
  const whole = warship('home');
  whole.add(guts());
  const group = new Group();
  const cast = shadow(uniforms);
  let triangles = 0;
  // The hangar's hall is made without plating, so it could not be cut. It gets some, and keeps its warm light.
  const hall = plating({ color: '#4a4038', cell: 0.7, rough: 0.6, metal: 0.1 });
  hall.emissive.set('#c07838');
  for (const { geometry, material: own, isLight } of weld(whole, true)) {
    parts(geometry);
    const isHall = !isLight && (own as MeshStandardMaterial).emissiveIntensity !== 1;
    const material = isHall ? hall : own;
    triangles += geometry.getAttribute('position').count / 3;
    if (!isLight) breakable(material as MeshStandardMaterial, uniforms);
    const mesh = new Mesh(geometry, isLight ? lamps(uniforms) : material);
    mesh.customDepthMaterial = cast;
    mesh.castShadow = mesh.receiveShadow = !isLight;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return {
    ...{ group, uniforms, triangles },
    update(t) {
      uniforms.uT.value = t;
      const isLit = t < WHEN.breakAft + 0.4 || (t < WHEN.breakAft + 1.5 && Math.sin(t * 47) > 0.2);
      hall.emissiveIntensity = isLit ? 0.4 : 0.02;
      // While it falls the shadow comes from the nose, and it leaves the same way it came.
      uniforms.uShade.value = shade(t);
      uniforms.uPieces.value.forEach((m, i) => {
        piecePose(i, t, m);
      });
    },
  };
}
