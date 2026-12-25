import {
  BufferGeometry,
  type CanvasTexture,
  type Color,
  CylinderGeometry,
  DataTexture,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import { canvas, wear } from '../../ship/study/model';
import lampFrag from './glsl/lamp.frag.glsl?raw';
import lampVert from './glsl/lamp.vert.glsl?raw';

/**
 * What every gate is built from. A gate's opening has radius 1 and faces along z. Shapes are made once, joined by
 * material, and drawn in one call each.
 */
const TUNING = {
  /** A little less than bare metal, so that the sun lights it from every side. */
  metal: 0.9,
  /** Radians of a circle that one straight piece may span. */
  step: 0.04,
  /** How strongly metal mirrors the sky round the ship. */
  mirror: 5.2,
  /** How far the gate's own light reaches over its metal, radii. */
  reach: 0.06,
  /** Light of the gate on its metal. */
  spill: 0.16,
  /** Light of the sky on sides that no star shines on, so that they are never black. */
  sky: [0.05, 0.065, 0.1],
  tile: { size: 512, cells: 8, octaves: 5, bend: 0.45 },
};

export type Pair = readonly [number, number];
const TURN = Math.PI * 2;

/** What all shaders of a gate share. */
export interface GateUniforms {
  [name: string]: IUniform;
  uTime: IUniform<number>;
  /** 0 is shut, 1 is open. */
  uOpen: IUniform<number>;
  uCharge: IUniform<number>;
  /** The width of a pixel at the gate, radii. */
  uPix: IUniform<number>;
  /** Colour of the state it is in. */
  uState: IUniform<Color>;
  /** The colour of the starlight it is filled with. */
  uStar: IUniform<Color>;
}

/** What the parts of a gate are made with. */
export interface GateKit {
  ctx: RenderContext;
  uniforms: GateUniforms;
}

/** Collects triangles with a position, a normal and a place on the surface. */
class Mould {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly uv: number[] = [];
  readonly i: number[] = [];
  put(p: readonly number[], n: readonly number[], u: number, v: number): number {
    this.p.push(...p);
    this.n.push(...n);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    return g;
  }
}

/**
 * A body swept along a circle from one angle to another. Its outline is given as radius and z, counterclockwise. Edges
 * of the outline stay hard. Its ends are closed, and drawn in a little so that they catch the light.
 */
export function sweep(
  outline: readonly Pair[],
  from: number,
  to: number,
  bevel = 0,
): BufferGeometry {
  const m = new Mould();
  const whole = to - from >= TURN - 1e-6;
  const count = Math.max(1, Math.ceil((to - from) / TUNING.step));
  const middle = outline
    .reduce(([a, b], [r, z]) => [a + r, b + z] as const, [0, 0] as Pair)
    .map((x) => x / outline.length) as unknown as Pair;
  const rows: { a: number; k: number }[] = [];
  const turn = bevel / middle[0];
  if (!whole && bevel) rows.push({ a: from, k: 0.82 });
  for (let i = 0; i <= count; i++) {
    const [lo, hi] = whole || !bevel ? [from, to] : [from + turn, to - turn];
    rows.push({ a: lo + ((hi - lo) * i) / count, k: 1 });
  }
  if (!whole && bevel) rows.push({ a: to, k: 0.82 });
  const at = ([r, z]: Pair, { a, k }: { a: number; k: number }) => {
    const [rr, zz] = [middle[0] + (r - middle[0]) * k, middle[1] + (z - middle[1]) * k];
    return [rr * Math.cos(a), rr * Math.sin(a), zz] as const;
  };
  let length = 0;
  for (const [j, p] of outline.entries()) {
    const q = outline[(j + 1) % outline.length]!;
    const [dr, dz] = [q[0] - p[0], q[1] - p[1]];
    const long = Math.hypot(dr, dz);
    const ids = rows.map((row) => {
      const [c, s] = [Math.cos(row.a), Math.sin(row.a)];
      const n = [(dz / long) * c, (dz / long) * s, -dr / long];
      const u = row.a * middle[0];
      return [m.put(at(p, row), n, u, length), m.put(at(q, row), n, u, length + long)] as const;
    });
    for (let i = 0; i + 1 < ids.length; i++) {
      const [[a, b], [c, d]] = [ids[i]!, ids[i + 1]!];
      m.i.push(a, c, b, b, c, d);
    }
    length += long;
  }
  if (!whole)
    for (const [row, way] of [
      [rows[0]!, -1],
      [rows.at(-1)!, 1],
    ] as const) {
      const n = [-Math.sin(row.a) * way, Math.cos(row.a) * way, 0];
      const ids = outline.map((p) => m.put(at(p, row), n, p[0], p[1]));
      for (let i = 1; i + 1 < ids.length; i++)
        m.i.push(ids[0]!, ids[way > 0 ? i + 1 : i]!, ids[way > 0 ? i : i + 1]!);
    }
  return m.build();
}

/** A plate between two radii and two heights with bevelled edges. */
export function plate(r: Pair, z: Pair, a: Pair, bevel = 0.006): BufferGeometry {
  const [[r0, r1], [z0, z1], b] = [r, z, bevel];
  const outline: Pair[] = [
    ...([
      [r0 + b, z0],
      [r1 - b, z0],
      [r1, z0 + b],
      [r1, z1 - b],
    ] as const),
    ...([
      [r1 - b, z1],
      [r0 + b, z1],
      [r0, z1 - b],
      [r0, z0 + b],
    ] as const),
  ];
  return sweep(outline, a[0], a[1], b);
}

/** From heights over a face to z, in rising order. */
export const over = (side: 1 | -1, low: number, high: number): Pair =>
  side > 0 ? [low, high] : [-high, -low];

/** So many equal parts of the circle, each with a gap at its ends, in radians. */
export const parts = (count: number, gap: number, shift = 0): Pair[] =>
  Array.from({ length: count }, (_, i) => [
    ((i + shift) / count) * TURN + gap / 2,
    ((i + 1 + shift) / count) * TURN - gap / 2,
  ]);

/** A round stud along z. */
export function stud(r: number, a: number, z: Pair, radius: number, sides = 10): BufferGeometry {
  const g = new CylinderGeometry(radius * 0.86, radius, z[1] - z[0], sides, 1);
  g.rotateX(((z[0] + z[1] >= 0 ? 1 : -1) * Math.PI) / 2);
  return g.translate(r * Math.cos(a), r * Math.sin(a), (z[0] + z[1]) / 2);
}

/** What a lamp does. */
export const LAMP = {
  /** Shines in the colour of the state. */
  state: 0,
  /** Fills up with starlight, clockwise from the top. */
  gauge: 1,
  /** Runs round when the way is free. */
  runner: 2,
} as const;

/** A flat light on a face. */
export function lamp(
  r: Pair,
  side: 1 | -1,
  z: number,
  a: Pair,
  kind: number,
  bright = 1,
): BufferGeometry {
  const m = new Mould();
  const count = Math.max(1, Math.ceil((a[1] - a[0]) / TUNING.step));
  const own: number[] = [];
  const middle = (a[0] + a[1]) / 2;
  const long = a[1] - a[0];
  for (let i = 0; i <= count; i++) {
    const at = a[0] + (long * i) / count;
    // A cell of the gauge is lit as a whole. A long strip has a place for each point.
    const b = kind === LAMP.gauge ? middle : at;
    const turn = Math.atan2(side * Math.cos(b), Math.sin(b)) / TURN;
    for (const k of [0, 1]) {
      const rr = r[k]!;
      m.put([rr * Math.cos(at), rr * Math.sin(at), side * z], [0, 0, side], i / count, k);
      own.push(kind, turn < 0 ? turn + 1 : turn, bright);
    }
    if (i === 0) continue;
    const [p, q, s, t] = [2 * i - 2, 2 * i - 1, 2 * i, 2 * i + 1];
    if (side > 0) m.i.push(p, q, s, q, t, s);
    else m.i.push(p, s, q, q, s, t);
  }
  const g = m.build();
  g.setAttribute('aLamp', new Float32BufferAttribute(own, 3));
  return g;
}

export const lampMaterial = ({ ctx, uniforms }: GateKit): ShaderMaterial =>
  new ShaderMaterial({
    ...{ name: 'gate-lamp', glslVersion: GLSL3, uniforms },
    ...{ vertexShader: ctx.glsl(lampVert), fragmentShader: ctx.glsl(lampFrag) },
  });

/** Joins what one material covers. */
export function join(all: BufferGeometry[]): BufferGeometry {
  const joined = mergeGeometries(all);
  for (const g of all) g.dispose();
  return joined;
}

/** Fine lines cut into a blade, and small marks along them: u runs from its foot to its tip. */
export const engraving = (): CanvasTexture =>
  canvas(1024, 256, (c) => {
    const rng = makeRng(derive(0, 'gate-engraving'));
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 9; i++) {
      const [x, tone] = [i * 113, Math.round(rng.range(196, 255))];
      c.fillStyle = `rgb(${tone},${tone},${tone})`;
      c.fillRect(x, 0, 113, 256);
      c.fillStyle = '#20242e';
      c.fillRect(x, 0, 3, 256);
      for (const y of [52, 200]) {
        c.fillRect(x + 12, y, rng.range(30, 88), 3);
        for (let k = 0; k < 3; k++) c.fillRect(x + 12 + k * 9, y + 9, 5, 5);
      }
    }
    c.fillStyle = '#d8a468';
    for (const y of [92, 161]) c.fillRect(0, y, 1024, 3);
  });

/** Metal that mirrors the sky and is lit by the gate's own light on the sides that face it. */
export function metal(
  color: string,
  roughness: number,
  { ctx, uniforms }: GateKit,
  more: MeshPhysicalMaterialParameters = {},
): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    // The map holds the roughness itself: soft stains and hair scratches.
    ...{ color, roughness: 1, metalness: TUNING.metal, envMapIntensity: TUNING.mirror },
    roughnessMap: wear(`gate-${color}`, roughness, 0.1, 260),
    ...more,
  });
  const chunk = ctx.glsl('#include <relativity>');
  material.onBeforeCompile = (shader) => {
    // All of them: those of the relativity chunk are among them.
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${chunk}\nvarying vec3 vGateP; varying vec3 vGateN; varying float vShift;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 at = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            at = instanceMatrix * at;
          #endif
          vec3 world = (modelMatrix * at).xyz;
          vShift = relDoppler(normalize(world - uRelCamPos));
          mvPosition = viewMatrix * vec4(relWorldPosition(world), 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGateP = position; vGateN = normal;
        #ifdef USE_INSTANCING
          vGateP = (instanceMatrix * vec4(position, 1.0)).xyz; vGateN = mat3(instanceMatrix) * normal;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${chunk}\nuniform vec3 uState; varying vec3 vGateP; varying vec3 vGateN; varying float vShift;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uRelBeta > 0.0) gl_FragColor.rgb = relSurface(gl_FragColor.rgb, 5800.0, vShift);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // The light stands along the edge of the opening.
          float gr = length(vGateP.xy);
          vec3 toLight = vec3(vGateP.xy / max(gr, 1e-3) * (0.99 - gr), -vGateP.z);
          float away = length(toLight);
          float faces = 0.25 + 0.75 * max(dot(normalize(vGateN), toLight / max(away, 1e-3)), 0.0);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(${TUNING.sky.join(', ')});
          totalEmissiveRadiance += uState * (0.25 + diffuseColor.rgb) * ${TUNING.spill} * faces * exp(-away / ${TUNING.reach});
        }`,
      );
  };
  return material;
}

/** Threads, soft clouds, specks and a slow warp, in one picture that repeats. */
export function tile(): DataTexture {
  const { size, cells, octaves } = TUNING.tile;
  const data = new Uint8Array(size * size * 4);
  const sum = (seed: string, ridged: boolean, wide: Pair) => {
    const out = new Float32Array(size * size);
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      const [w, h] = wide.map((k) => cells * k * 2 ** o) as [number, number];
      const rng = makeRng(derive(o, seed));
      const grid = Float32Array.from({ length: w * h }, () => rng.float());
      const gain = 0.55 ** o;
      total += gain;
      const soft = (t: number) => t * t * (3 - 2 * t);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const [fx, fy] = [(x / size) * w, (y / size) * h];
          const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
          const [u, v] = [soft(fx - ix), soft(fy - iy)];
          const g = (i: number, j: number) => grid[((iy + j) % h) * w + ((ix + i) % w)]!;
          const n =
            (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
          out[y * size + x]! += gain * (ridged ? (1 - Math.abs(2 * n - 1)) ** 3 : n);
        }
    }
    return out.map((v) => v / total);
  };
  // Threads are long in v, which runs into the gate.
  const layers = [
    sum('gate-threads', true, [2, 0.5]),
    sum('gate-cloud', false, [0.5, 0.5]),
    sum('gate-veins', true, [0.5, 0.5]),
  ];
  // The clouds and veins are bent by each other. Without it the squares of the sum are seen.
  const [, cloud, veins] = layers as [Float32Array, Float32Array, Float32Array];
  const [bx, by] = [sum('gate-bend-x', false, [0.5, 0.5]), sum('gate-bend-y', false, [0.5, 0.5])];
  const wrap = (x: number) => ((x % size) + size) % size;
  const bent = (from: Float32Array, far: number) =>
    from.map((_, i) => {
      const x = (i % size) + (bx[i]! - 0.5) * far * size;
      const y = Math.floor(i / size) + (by[i]! - 0.5) * far * size;
      const [ix, iy] = [Math.floor(x), Math.floor(y)];
      const [u, v] = [x - ix, y - iy];
      const g = (a: number, b: number) => from[wrap(iy + b) * size + wrap(ix + a)]!;
      return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
    });
  layers[1] = bent(cloud, TUNING.tile.bend);
  layers[2] = bent(veins, TUNING.tile.bend * 1.6);
  const rng = makeRng(derive(0, 'gate-specks'));
  for (const [k, layer] of layers.entries()) {
    const low = layer.reduce((a, b) => Math.min(a, b));
    const high = layer.reduce((a, b) => Math.max(a, b));
    layer.forEach((v, i) => {
      data[i * 4 + k] = Math.round((255 * (v - low)) / (high - low));
    });
  }
  for (let i = 0; i < 900; i++) {
    const at = (rng.int(0, size - 1) + size * rng.int(0, size - 1)) * 4 + 3;
    data[at] = Math.round(255 * rng.range(0.25, 1) ** 2);
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
