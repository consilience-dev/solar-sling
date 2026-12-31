import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { patch } from './develop';
import { HULLS } from './look';
import { marks } from './marks';
import plated from './plated.glsl?raw';
import skin from './skin.glsl?raw';

/** The parts that the ships of the story are built of: hulls drawn through cross-sections, their plates, and their clutter. */

export interface Paint {
  color: string;
  /** How large one plate is. */
  cell: number;
  /** The share of plates that are made of smaller ones. */
  fine?: number;
  rough?: number;
  metal?: number;
  /** 0 to 1: how many of the places for windows have one. */
  windows?: number;
  windowColor?: Color;
  wear?: number;
  /** A painted stripe: its height, how thick, how strong. */
  stripe?: [number, number, number];
  trim?: string;
  /** Places where the hull is torn open: middle and radius. */
  torn?: [number, number, number, number][];
  /** 0 to 1: a hull that is kept clean, its plates alike and under a clear coat. */
  neat?: number;
  /** Plates follow the hull round its curves, by its `uv`, in place of being cut along the three axes. */
  wrapped?: boolean;
  /** 0 to 1: how strongly the seams between plates show. */
  seam?: number;
  /** 0 to 1: how much of what is only seen close by the plates have: hatches, bolts, streaks, scratches, tints. */
  detail?: number;
  /** The size that windows are measured by, if it is not that of the plates. */
  pane?: number;
  /** An opening with cut corners through both sides, with a lit edge: its middle (z, y), half its length and height. */
  door?: [number, number, number, number];
  /** The new look, with what each kind of surface looks like, how large its details are, and how strong its seams. */
  skin?: {
    base: readonly string[];
    scale: number;
    bolder?: number;
    marks?: readonly Mark[];
    sheen?: Sheen;
    finer?: number;
    /** Small plates in straight rows, in place of others: how long and how wide. */
    rows?: readonly [number, number];
  };
  /** A band of dark glass with lights behind it: its height, half its thickness, and how far back it reaches. */
  visor?: [number, number, number];
}

/** How dull its shielding and its paint are, 0 to 1, and how much of a metal each is. */
export type Sheen = readonly [number, number, number, number];
const DULL: Sheen = [0.46, 0.8, 0, 0];

/** A word on a hull: its middle, which way is up on the plate, how high it is, its row in marks.ts, and which way it reads along z. */
export interface Mark {
  at: Vector3;
  up: Vector3;
  high: number;
  row: number;
  way: 1 | -1;
}

/** The switch: `?hull=0` in the address draws the ships as they were, without fine detail and rooms behind the windows. */
export const NICER = !/[?&]hull=0/.test(globalThis.location?.search ?? '');

export function plating(p: Paint): MeshStandardMaterial {
  const look = { color: p.color, roughness: p.rough ?? 0.55, metalness: p.metal ?? 0.35 };
  const m = p.neat
    ? new MeshPhysicalMaterial({ ...look, clearcoat: p.neat, clearcoatRoughness: 0.06 })
    : new MeshStandardMaterial(look);
  const own = HULLS ? p.skin : undefined;
  if (own) {
    m.color.set('#ffffff');
    m.vertexColors = true;
    m.userData.base = own.base.map((c) => new Color(c));
    m.defines = { ...m.defines, SKIN: '' };
  }
  if (p.wrapped) m.defines = { ...m.defines, WRAPPED: '' };
  const detail = NICER && !own ? (p.detail ?? 0) : 0;
  if (detail > 0) m.defines = { ...m.defines, DETAIL: detail.toFixed(2) };
  const torn = Array.from({ length: 8 }, (_, i) => new Vector4(...(p.torn?.[i] ?? [0, 0, 0, 0])));
  const paint = patch(m, (s) => {
    Object.assign(s.uniforms, {
      ...{
        uFine: { value: p.fine ?? 0.48 },
        uCell: { value: p.cell },
        uWindows: { value: p.windows ?? 0 },
      },
      ...{ uWear: { value: p.wear ?? 0.5 }, uTrim: { value: new Color(p.trim ?? '#b4552a') } },
      uGlow: { value: p.windowColor ?? new Color(3.2, 2.3, 1.3) },
      uStripe: { value: new Vector3(...(p.stripe ?? [0, 0, 0])) },
      uTorn: { value: torn },
      uNeat: { value: p.neat ?? 0 },
      uSeam: { value: p.seam ?? 1 },
      uPane: { value: p.pane ?? p.cell },
      uDoor: { value: new Vector4(...(p.door ?? [0, 0, 0, 0])) },
      uVisor: { value: new Vector3(...(p.visor ?? [0, 0, 0])) },
    });
    if (own) {
      const list = Array.from({ length: 4 }, (_, i) => own.marks?.[i]);
      Object.assign(s.uniforms, {
        uScale: { value: own.scale },
        uBolder: { value: own.bolder ?? 1 },
        uSheen: { value: new Vector4(...(own.sheen ?? DULL)) },
        uFiner: { value: own.finer ?? 1 },
        uRows: { value: new Vector2(...(own.rows ?? [0, 0])) },
        tMarks: { value: words() },
        uMarkAt: {
          value: list.map(
            (k) => new Vector4(...(k?.at.toArray() ?? [0, 0, 0]), k ? k.way * (k.row + 1) : 1),
          ),
        },
        uMarkUp: {
          value: list.map((k) => new Vector4(...(k?.up.toArray() ?? [0, 1, 0]), k?.high ?? 0)),
        },
      });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec4 aPlate; varying vec4 vSkin;',
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aPlate;');
    }
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vShip; varying vec3 vFace; varying vec2 vWrap;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWrap = uv;
        #ifdef USE_INSTANCING
          vShip = (instanceMatrix * vec4(position, 1.0)).xyz; vFace = normalize(mat3(instanceMatrix) * normal);
        #else
          vShip = position; vFace = normal;
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform mat3 normalMatrix;\n${plated}\n${own ? skin : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float gPix = max(length(fwidth(vShip)), 1e-5);
        float gTorn = 9.0; for (int i = 0; i < 8; i++) if (uTorn[i].w > 0.0) gTorn = min(gTorn, length(vShip - uTorn[i].xyz) / uTorn[i].w);
        gTorn += 0.55 * (pf(vShip * 3.0 / uCell) - 0.5) + 0.25 * (pn3(vShip * 14.0 / uCell) - 0.5);
        if (gTorn < 0.62) discard;
        vec3 fa = abs(vFace); vec3 gU, gV; vec2 at;
        if (fa.x > max(fa.y, fa.z)) { at = vShip.zy; gU = vec3(0,0,1); gV = vec3(0,1,0); }
        else if (fa.y > fa.z) { at = vShip.zx; gU = vec3(0,0,1); gV = vec3(1,0,0); }
        else { at = vShip.xy; gU = vec3(1,0,0); gV = vec3(0,1,0); }
        #ifdef WRAPPED
          at = vWrap;
          { vec3 px = dFdx(vShip), py = dFdy(vShip); vec2 ax = dFdx(at), ay = dFdy(at); float turn = ax.x * ay.y - ax.y * ay.x;
            gU = normalize((px * ay.y - py * ax.y) * sign(turn) + 1e-9); gV = normalize((py * ax.x - px * ay.x) * sign(turn) + 1e-9); }
        #endif
        float gDoor = 9.0;
        if (uDoor.z > 0.0 && fa.x > 0.5) { vec2 q = abs(vShip.zy - uDoor.xy) - uDoor.zw; gDoor = max(max(q.x, q.y), 0.7071 * (q.x + q.y + 0.4)); }
        if (gDoor < 0.0) discard;
        float gVisor = uVisor.y > 0.0 && vShip.z < uVisor.z ? smoothstep(gPix, -gPix, abs(vShip.y - uVisor.x) - uVisor.y) : 0.0;
        ${own ? SKIN_COLOR : PLATE_COLOR}
        float soot = 1.0 - smoothstep(0.62, 1.9, gTorn);
        diffuseColor.rgb *= 1.0 - 0.93 * soot;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        ${own ? 'roughnessFactor = clamp(gRough + 0.4 * soot, 0.14, 1.0);' : PLATE_ROUGH}
        roughnessFactor = mix(roughnessFactor, 0.08, gVisor);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{ // The edges of each plate are rounded off.
          ${own ? 'vec2 tilt = gBent;' : PLATE_TILT}
          normal = normalize(normal + uSeam * (normalMatrix * (gU * tilt.x + gV * tilt.y))); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `if (uWindows > 0.0 && fa.x + 0.5 * fa.y > 0.5) {
          // Rows of windows, deck over deck, in bands that some plates have.
          vec2 cell = uPane * vec2(0.085, 0.17); vec2 g = at / cell; vec2 id = floor(g), f = fract(g);
          float deck = step(0.62, ph(vec2(id.y, 4.0))); float band = step(1.0 - uWindows, ph(vec2(floor(at.x / (uPane * 1.9))${own ? ' + floor(vSkin.z * 977.0)' : ''}, id.y * 3.0)));
          float on = step(0.35, ph(id + 0.5)); vec2 e = 0.5 - abs(f - 0.5);
          ${own ? '// On smooth plates they stand in small groups, never in a line right round.\n          if (vSkin.w > 0.5) band *= step(0.66, ph(vec2(floor(id.y / 3.0) + 17.0, floor(at.x / (uPane * 1.9)) + floor(vSkin.z * 331.0))));' : ''}
          float soft = gPix / cell.x; float pane = smoothstep(0.24 - soft, 0.24 + soft, e.x) * smoothstep(0.34 - soft * 0.5, 0.34 + soft * 0.5, e.y);
          totalEmissiveRadiance += uGlow * deck * band * on * pane * (0.35 + 1.1 * ph(id + 7.0)) * (1.0 - soot);
        }
        totalEmissiveRadiance += uGlow * 1.6 * smoothstep(0.05 + gPix, 0.05, gDoor);
        totalEmissiveRadiance += uGlow * gVisor * smoothstep(0.55, 0.25, abs(vShip.y - uVisor.x) / max(uVisor.y, 1e-4)) * smoothstep(0.06, 0.12, abs(fract(at.y * 2.2) - 0.5)) * 1.1;
        // Torn metal still glows at its edge.
        float ember = (1.0 - smoothstep(0.62, 0.80, gTorn)) * (0.3 + 0.9 * grime);
        totalEmissiveRadiance += vec3(5.0, 0.95, 0.10) * ember * ember * 1.6;`,
      );
    if (own)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;',
      );
  });
  if (own) {
    const key = paint.customProgramCacheKey();
    paint.customProgramCacheKey = () => `${key} skin`;
  }
  return paint;
}

const PLATE_COLOR = `vec4 big = plates(at, vec2(uCell * 2.6, uCell));
        vec4 fine = plates(at + 3.3, vec2(uCell * 0.62, uCell * 0.27));
        bool hasFine = ph(vec2(big.z, 1.3)) < uFine;
        float eBig = length(big.xy), eFine = hasFine ? length(fine.xy) : 1e3;
        float wBig = uCell * 0.014, wFine = uCell * 0.007;
        float line = max((1.0 - smoothstep(wBig, wBig + gPix, eBig)) * min(1.0, 2.0 * wBig / gPix), 0.7 * (1.0 - smoothstep(wFine, wFine + gPix, eFine)) * min(1.0, 2.0 * wFine / gPix));
        float tone = 0.80 + 0.30 * ph(vec2(big.z, 5.0)) + (hasFine ? 0.16 * (ph(vec2(fine.z, 8.0)) - 0.5) : 0.0);
        tone = mix(tone, 0.94 + 0.08 * ph(vec2(big.z, 5.0)), uNeat);
        if (ph(vec2(big.z, 11.0)) > 0.93) tone *= mix(0.45, 0.72, uNeat);
        float dirt = pf(vShip * vec3(1.6, 1.6, 0.45) / uCell);
        float grime = pf(vShip * 5.0 / uCell);
        diffuseColor.rgb *= tone;
        float inStripe = step(abs(vShip.y - uStripe.x), uStripe.y) * uStripe.z * step(0.5, fa.x + fa.y * 0.0) * step(0.36, grime + uNeat);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * tone, inStripe);
        diffuseColor.rgb *= mix(1.0, 0.35 + 1.05 * dirt, uWear);
        float chip = smoothstep(uCell * 0.10, 0.0, eBig) * smoothstep(0.55, 0.72, grime) * uWear;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42), 0.55 * chip);
        diffuseColor.rgb *= 1.0 - 0.78 * line * uSeam;
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, smoothstep(0.17 + gPix, 0.17, gDoor));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), gVisor);
        #ifdef DETAIL
          vec4 tiny; bool hasTiny; float gStreak, gScratch, gBolt;
          diffuseColor.rgb *= detailed(at, vShip, big, fine, hasFine, eBig, gPix, grime, dirt, tiny, hasTiny, gStreak, gScratch, gBolt);
        #endif`;
const PLATE_ROUGH = `roughnessFactor = clamp(roughnessFactor * (0.72 + 0.55 * ph(vec2(big.z, 21.0))) + 0.35 * (grime - 0.5) * (1.0 - 0.8 * uNeat) + 0.4 * soot, 0.12, 1.0);
        #ifdef DETAIL
          roughnessFactor = clamp(roughnessFactor + DETAIL * (0.30 * gStreak - 0.10 - 0.16 * gScratch + (hasTiny ? 0.22 * (ph(vec2(tiny.z, 6.0)) - 0.4) : 0.0)), 0.12, 1.0);
        #endif`;
const PLATE_TILT = `float r1 = uCell * 0.05, r2 = uCell * 0.022;
          vec2 tilt = normalize(big.xy + 1e-6) * smoothstep(r1, 0.0, eBig) * 0.7 * smoothstep(r1 * 3.0, r1, gPix);
          if (hasFine) tilt += normalize(fine.xy + 1e-6) * smoothstep(r2, 0.0, eFine) * 0.5 * smoothstep(r2 * 3.0, r2, gPix);
          #ifdef DETAIL
            float r3 = uCell * 0.012;
            if (hasTiny) tilt += normalize(tiny.xy + 1e-6) * smoothstep(r3, 0.0, length(tiny.xy)) * 0.6 * smoothstep(r3 * 2.0, r3 * 0.5, gPix) * (ph(vec2(tiny.z, 12.0)) < 0.5 ? 1.0 : -1.0) / max(uSeam, 0.3);
            tilt += gLean * DETAIL;
          #endif`;
const SKIN_COLOR = `
        { // Along and across a plate, as it says itself.
          vec3 px = dFdx(vShip), py = dFdy(vShip); vec2 ax = dFdx(vSkin.xy), ay = dFdy(vSkin.xy); float turn = ax.x * ay.y - ax.y * ay.x;
          gU = normalize((px * ay.y - py * ax.y) * sign(turn) + 1e-9); gV = normalize((py * ax.x - px * ay.x) * sign(turn) + 1e-9); }
        if (vSkin.w > 0.5 && vSkin.w < 3.5) at = vSkin.xy;
        vec4 big = vec4(uCell, uCell, floor(vSkin.z * 4096.0), 0.0);
        float line = 0.0, dirt = 0.5, grime = pf(vShip * 5.0 / uCell);
        diffuseColor.rgb = skinned(diffuseColor.rgb, vShip, vFace, gPix);
        diffuseColor.rgb *= 1.0 - 0.78 * line * uSeam;
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, smoothstep(0.17 + gPix, 0.17, gDoor));`;
let written: ReturnType<typeof marks> | undefined;
/** All hulls share one picture of the words. */
const words = () => {
  written ??= marks();
  return written;
};

/** One cross-section: half width, top, bottom, how far the corners are cut, and how much narrower the top is. */
export interface Section {
  z: number;
  w: number;
  t: number;
  b: number;
  cut?: number;
  slope?: number;
  x?: number;
  y?: number;
}
export const outline = ({
  w,
  t,
  b,
  cut = 0.35,
  slope = 0.7,
  x = 0,
  y = 0,
}: Section): [number, number][] =>
  (
    [
      [w * slope, t],
      [w, t - (w - w * slope) * cut * 1.4],
      [w, -b + b * cut],
      [w * (1 - 0.5 * cut), -b],
      [-w * (1 - 0.5 * cut), -b],
      [-w, -b + b * cut],
      [-w, t - (w - w * slope) * cut * 1.4],
      [-w * slope, t],
    ] as [number, number][]
  ).map(([a, c]) => [a + x, c + y]);

/** A hull of flat faces through its sections, closed at both ends. */
export function loft(sections: readonly Section[]): BufferGeometry {
  const p: number[] = [];
  const tri = (...v: number[][]) => {
    for (const q of v) p.push(...(q as [number, number, number]));
  };
  const rings = sections.map((s) => outline(s).map(([x, y]) => [x, y, s.z]));
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < 8; i++) {
      const [a, b] = [rings[j]![i]!, rings[j]![(i + 1) % 8]!];
      const [c, d] = [rings[j + 1]![i]!, rings[j + 1]![(i + 1) % 8]!];
      tri(a, c, b, b, c, d);
    }
  const [first, end] = [rings[0]!, rings.at(-1)!];
  for (let i = 1; i < 7; i++) {
    tri(first[0]!, first[i]!, first[i + 1]!);
    tri(end[0]!, end[i + 1]!, end[i]!);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** The same hull drawn smoothly: its corners rounded, its sections joined by curves. For what is seen close by. */
export function sleek(
  sections: readonly Section[],
  soft = 3.2,
  along = 40,
  around = 72,
): BufferGeometry {
  const mid = (k: number, f: (q: Section) => number) => {
    const i = Math.min(sections.length - 2, Math.floor(k));
    const t = k - i;
    const at = (j: number) => f(sections[Math.min(sections.length - 1, Math.max(0, j))]!);
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    // Kept between its two ends, so that a step in the hull does not swing out.
    const y = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    return Math.min(Math.max(y, Math.min(b, c)), Math.max(b, c));
  };
  const p: number[] = [];
  const wrap: number[] = [];
  const index: number[] = [];
  // The girth that plates are measured by, the same from nose to tail, so that their rows run on.
  const girth = Math.max(...sections.map((q) => (q.w + (q.t + q.b) / 2) / 2));
  const ring = (k: number, shrink: number) => {
    const [w, t, b, z, x, y, slope] = [
      mid(k, (q) => q.w) * shrink,
      mid(k, (q) => q.t),
      mid(k, (q) => q.b),
      mid(k, (q) => q.z),
      mid(k, (q) => q.x ?? 0),
      mid(k, (q) => q.y ?? 0),
      mid(k, (q) => q.slope ?? 0.7),
    ];
    const [half, middle] = [((t + b) / 2) * shrink, (t - b) / 2];
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      wrap.push(z, a * girth);
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const px = Math.sign(c) * Math.abs(c) ** (2 / soft);
      const py = Math.sign(s) * Math.abs(s) ** (2 / soft);
      p.push(x + w * px * (1 - (1 - slope) * Math.max(0, py)), y + middle + half * py, z);
    }
  };
  const last = sections.length - 1;
  const cap = [0.0, 0.7, 0.93];
  for (const c of cap) ring(0, c);
  for (let j = 0; j <= along; j++) ring((j / along) * last, 1);
  for (const c of [...cap].reverse()) ring(last, c);
  const wide = around + 1;
  const rows = p.length / 3 / wide;
  for (let j = 0; j + 1 < rows; j++)
    for (let i = 0; i < around; i++) {
      const a = j * wide + i;
      index.push(a, a + 1, a + wide, a + 1, a + 1 + wide, a + wide);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new Float32BufferAttribute(wrap, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Where the skin closes on itself, both edges face the same way.
  const n = g.getAttribute('normal');
  for (let j = 0; j < rows; j++) {
    const [a, b] = [j * wide, j * wide + around];
    const sum = new Vector3()
      .fromBufferAttribute(n, a)
      .add(new Vector3().fromBufferAttribute(n, b));
    sum.normalize();
    n.setXYZ(a, sum.x, sum.y, sum.z);
    n.setXYZ(b, sum.x, sum.y, sum.z);
  }
  return g.toNonIndexed();
}

/** A box with its edges cut. */
export function block(): BufferGeometry {
  const g = new BoxGeometry(1, 1, 1);
  const s = loft([
    { z: -0.5, w: 0.4, t: 0.4, b: 0.4, cut: 0.2, slope: 0.85 },
    { z: -0.4, w: 0.5, t: 0.5, b: 0.5, cut: 0.2, slope: 0.85 },
    { z: 0.4, w: 0.5, t: 0.5, b: 0.5, cut: 0.2, slope: 0.85 },
    { z: 0.5, w: 0.4, t: 0.4, b: 0.4, cut: 0.2, slope: 0.85 },
  ]);
  g.dispose();
  return s;
}

/** Boxes, pipes and hatches over a hull's faces, laid along it. `keep` says how thickly at a place, 0 to 1. */
export function clutter(
  on: BufferGeometry,
  m: MeshStandardMaterial,
  rng: Rng,
  many: number,
  size: number,
  keep: (p: Vector3, n: Vector3) => number = () => 1,
): InstancedMesh {
  const at = on.getAttribute('position');
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const areas: number[] = [];
  let sum = 0;
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i);
    b.fromBufferAttribute(at, i + 1).sub(a);
    c.fromBufferAttribute(at, i + 2).sub(a);
    sum += b.cross(c).length();
    areas.push(sum);
  }
  const mesh = new InstancedMesh(block(), m, many);
  const [n, x, z, p] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const turn = new Matrix4();
  const q = new Quaternion();
  let made = 0;
  for (let tries = 0; tries < many * 6 && made < many; tries++) {
    const pick = rng.float() * sum;
    const i =
      3 *
      Math.max(
        0,
        areas.findIndex((v) => v >= pick),
      );
    a.fromBufferAttribute(at, i);
    b.fromBufferAttribute(at, i + 1).sub(a);
    c.fromBufferAttribute(at, i + 2).sub(a);
    n.crossVectors(b, c).normalize();
    let [u, v] = [rng.float(), rng.float()];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    p.copy(a).addScaledVector(b, u).addScaledVector(c, v);
    if (rng.float() > keep(p, n)) continue;
    z.set(0, 0, 1).addScaledVector(n, -n.z);
    if (z.lengthSq() < 0.05) z.set(1, 0, 0).addScaledVector(n, -n.x);
    z.normalize();
    x.crossVectors(n, z);
    q.setFromRotationMatrix(turn.makeBasis(x, n, z));
    const s = size * (0.35 + 1.5 * rng.float() ** 3);
    const long = rng.float() < 0.3 ? rng.range(2.5, 7) : rng.range(0.8, 2.2);
    const high = s * rng.range(0.25, 0.8);
    mesh.setMatrixAt(made, turn.compose(p, q, new Vector3(s, high, s * long)));
    mesh.setColorAt(made++, new Color().setScalar(rng.range(0.55, 1.1)));
  }
  mesh.count = made;
  return mesh;
}

export const part = (g: BufferGeometry, m: MeshStandardMaterial) => new Mesh(g, m);
