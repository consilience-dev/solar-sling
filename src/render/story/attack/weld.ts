import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type InstancedMesh,
  type Material,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { HULLS } from '../study/look';

/**
 * Makes one mesh for each material out of a ship of thousands of parts, so that it draws in a handful of calls, and keeps
 * for each triangle which loose bit of the ship it belongs to: a slab, a box, a window. The bits can then fly off in the
 * vertex shader.
 */
const TUNING = {
  /** Bits that reach further than this from their middle are part of the frame: they are cut into chunks. */
  frameReach: 2.6,
  /** No edge of the frame stays longer than this, and chunks are about as large as this. */
  frameEdge: 0.9,
  chunk: 1.5,
  /** Corners closer than this are one corner. */
  same: 1e-3,
};

/** Says how long an edge may be at a place, so that the metal there can bend and run. Null where it stays as it is. */
export type Finer = (at: readonly [number, number, number], reach: number) => number | null;

export interface Welded {
  geometry: BufferGeometry;
  material: Material;
  /** Shines by itself, casts nothing. */
  isLight: boolean;
}

interface Pile {
  material: Material;
  isLight: boolean;
  p: number[];
  n: number[];
  c: number[];
  /** Middle of the bit, and its lot: 0 to 1, or 2 to 3 for a chunk of the frame. */
  bit: number[];
  /** What plates say of themselves: along, across, their lot and what they are made of. Only in the new look. */
  s: number[];
}

/** The lot of a place: the same place always draws the same number from 0 to 1. */
export function lot(x: number, y: number, z: number): number {
  let h = 2166136261;
  for (const v of [x, y, z]) h = Math.imul(h ^ Math.round(v * 512), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** For each triangle, the bit it belongs to: triangles that share a corner are one bit. */
export function bits(p: ArrayLike<number>): Int32Array {
  const many = p.length / 9;
  const parent = Int32Array.from({ length: many }, (_, i) => i);
  const root = (i: number) => {
    let r = i;
    while (parent[r] !== r) r = parent[r]!;
    let k = i;
    while (parent[k] !== r) {
      const next = parent[k]!;
      parent[k] = r;
      k = next;
    }
    return r;
  };
  const seen = new Map<string, number>();
  for (let i = 0; i < many * 3; i++) {
    const key = [0, 1, 2].map((a) => Math.round(p[i * 3 + a]! / TUNING.same)).join();
    const t = Math.floor(i / 3);
    const other = seen.get(key);
    if (other === undefined) seen.set(key, t);
    else parent[root(t)] = root(other);
  }
  return Int32Array.from({ length: many }, (_, i) => root(i));
}

/** Halves the longest edge of each triangle until none is longer than `edge`. Neighbours are cut at the same places. */
export function cutUp(p: readonly number[], edge: number): number[] {
  const out: number[] = [];
  const todo: number[][] = [];
  for (let i = 0; i < p.length; i += 9) todo.push(p.slice(i, i + 9));
  while (todo.length > 0) {
    const t = todo.pop()!;
    let [long, at] = [0, 0];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const l = Math.hypot(
        t[i * 3]! - t[j * 3]!,
        t[i * 3 + 1]! - t[j * 3 + 1]!,
        t[i * 3 + 2]! - t[j * 3 + 2]!,
      );
      if (l > long + 1e-6) [long, at] = [l, i];
    }
    if (long <= edge) {
      out.push(...t);
      continue;
    }
    const corner = (i: number) => t.slice((i % 3) * 3, (i % 3) * 3 + 3);
    const [a, b, c] = [corner(at), corner(at + 1), corner(at + 2)];
    const m = a.map((v, i) => (v + b[i]!) / 2);
    todo.push([...a, ...m, ...c], [...m, ...b, ...c]);
  }
  return out;
}

const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
/** Adds flat triangles with one colour each, and sorts them into bits. */
function lay(
  pile: Pile,
  corners: number[],
  colors: number[] | null,
  breaks: boolean,
  finer?: Finer,
  /** The corners of what this is only a part of: both stay together, and share one lot. */
  partOf?: number[],
  /** Of a smooth part: for each corner its normal, its colour and its skin. */
  fine?: Fine,
  kind = 0,
): void {
  const whole = breaks ? bits(corners) : new Int32Array(corners.length / 9);
  const boxes = new Map<number, number[]>();
  if (breaks)
    whole.forEach((k, t) => {
      const box = boxes.get(k) ?? [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      const from = partOf ?? corners.slice(t * 9, t * 9 + 9);
      for (let i = 0; i < from.length; i++) {
        const v = from[i]!;
        const x = i % 3;
        box[x] = Math.min(box[x]!, v);
        box[x + 3] = Math.max(box[x + 3]!, v);
      }
      boxes.set(k, box);
    });
  let from: readonly number[] = [];
  let first = 0;
  /** What a kind of surface looks like, in the new look. */
  const base = (k: number) => (pile.material.userData.base as Color[] | undefined)?.[k];
  const put = (
    t: readonly number[],
    tone: readonly number[],
    bit: readonly number[],
    /** The lot of its paint. The chunks of one large part share it, or their seams would not meet. */
    own1 = bit[3]! % 1,
  ) => {
    if (fine) {
      for (let i = 0; i < 3; i++) {
        pile.p.push(t[i * 3]!, t[i * 3 + 1]!, t[i * 3 + 2]!);
        pile.bit.push(bit[0]!, bit[1]!, bit[2]!, bit[3]!);
        shares(from, t, i, share);
        const mix = (list: readonly number[], size: number, k: number) =>
          share.reduce((sum, w, j) => sum + w * list[(first * 3 + j) * size + k]!, 0);
        a.set(mix(fine.n, 3, 0), mix(fine.n, 3, 1), mix(fine.n, 3, 2)).normalize();
        pile.n.push(a.x, a.y, a.z);
        const own = base(Math.round(fine.s[first * 12 + 3]!))?.toArray() ?? [1, 1, 1];
        for (let k = 0; k < 3; k++) pile.c.push(mix(fine.c, 3, k) * own[k]!);
        for (let k = 0; k < 4; k++) pile.s.push(mix(fine.s, 4, k));
      }
      return;
    }
    a.fromArray(t, 0);
    b.fromArray(t, 3).sub(a);
    c.fromArray(t, 6).sub(a);
    const n = b.cross(c).normalize();
    for (let i = 0; i < 9; i++) pile.p.push(t[i]!);
    for (let i = 0; i < 3; i++) {
      pile.n.push(n.x, n.y, n.z);
      const own = base(kind);
      if (own) pile.c.push(tone[0]! * own.r, tone[1]! * own.g, tone[2]! * own.b);
      else pile.c.push(tone[0]!, tone[1]!, tone[2]!);
      pile.bit.push(bit[0]!, bit[1]!, bit[2]!, bit[3]!);
      if (HULLS) {
        const [x, y, z] = [t[i * 3]!, t[i * 3 + 1]!, t[i * 3 + 2]!];
        const [nx, ny, nz] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
        const at = nx > Math.max(ny, nz) ? [z, y] : ny > nz ? [z, x] : [x, y];
        pile.s.push(at[0]!, at[1]!, own1, kind);
      }
    }
  };
  for (let t = 0; t < whole.length; t++) {
    const own = corners.slice(t * 9, t * 9 + 9);
    [from, first] = [own, t];
    const tone = colors ? colors.slice(t * 9, t * 9 + 3) : [1, 1, 1];
    const box = boxes.get(whole[t]!);
    if (!box) {
      put(own, tone, [0, 0, 0, 0]);
      continue;
    }
    const mid = [0, 1, 2].map((i) => (box[i]! + box[i + 3]!) / 2) as [number, number, number];
    const reach = Math.hypot(...[0, 1, 2].map((i) => (box[i + 3]! - box[i]!) / 2));
    if (reach <= TUNING.frameReach) {
      const edge = finer?.(mid, reach) ?? null;
      const all = edge === null ? own : cutUp(own, edge);
      for (let i = 0; i < all.length; i += 9) put(all.slice(i, i + 9), tone, [...mid, lot(...mid)]);
      continue;
    }
    const small = cutUp(own, TUNING.frameEdge);
    for (let i = 0; i < small.length; i += 9) {
      const s = small.slice(i, i + 9);
      const cell = [0, 1, 2].map((k) => {
        const v = (s[k]! + s[k + 3]! + s[k + 6]!) / 3;
        return (Math.floor(v / TUNING.chunk + 0.137 * k) + 0.5 - 0.137 * k) * TUNING.chunk;
      }) as [number, number, number];
      put(s, tone, [...cell, 2 + lot(...cell)], lot(...mid));
    }
  }
}

/** What a smooth part has at each corner, three to a triangle. */
interface Fine {
  n: number[];
  c: number[];
  s: number[];
}
const share: [number, number, number] = [0, 0, 0];
const [ab, ac, ap] = [new Vector3(), new Vector3(), new Vector3()];
/** How a corner of a piece cut out of a triangle is made up of that triangle's three. */
function shares(
  whole: readonly number[],
  piece: readonly number[],
  i: number,
  out: number[],
): void {
  a.fromArray(whole as number[], 0);
  ab.fromArray(whole as number[], 3).sub(a);
  ac.fromArray(whole as number[], 6).sub(a);
  ap.fromArray(piece as number[], i * 3).sub(a);
  const [d00, d01, d11] = [ab.dot(ab), ab.dot(ac), ac.dot(ac)];
  const [d20, d21] = [ap.dot(ab), ap.dot(ac)];
  const under = d00 * d11 - d01 * d01;
  // A triangle without an area has nothing between its corners.
  if (Math.abs(under) < 1e-14) {
    for (let k = 0; k < 3; k++) out[k] = k === i ? 1 : 0;
    return;
  }
  const v = (d11 * d20 - d01 * d21) / under;
  const w = (d00 * d21 - d01 * d20) / under;
  out[0] = 1 - v - w;
  out[1] = v;
  out[2] = w;
}

const isBox = (m: Mesh) => (m as InstancedMesh).isInstancedMesh === true;
/** A plain box: 12 triangles for what is a metre large on a ship of 400. */
const BOX = (() => {
  const f: number[] = [];
  const h = 0.5;
  const quad = (q: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) f.push(...q[i]!);
  };
  for (let axis = 0; axis < 3; axis++)
    for (const s of [-1, 1]) {
      const at = (u: number, v: number) => {
        const p = [0, 0, 0];
        p[axis] = s * h;
        p[(axis + 1) % 3] = u * h * s;
        p[(axis + 2) % 3] = v * h;
        return p;
      };
      quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
    }
  return f;
})();

/** `breaks`: whether to sort it into bits. */
export function weld(root: Object3D, breaks: boolean, finer?: Finer): Welded[] {
  root.updateMatrixWorld(true);
  const from = new Matrix4().copy(root.matrixWorld).invert();
  const piles = new Map<Material, Pile>();
  const v = new Vector3();
  const local = new Matrix4();
  const one = new Matrix4();
  const tint = new Color();
  /** All that shines by itself is drawn as one, each lamp's light in its corners. */
  const lamps = new MeshBasicMaterial();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    local.multiplyMatrices(from, mesh.matrixWorld);
    const materials = [mesh.material].flat();
    const g = isBox(mesh)
      ? null
      : mesh.geometry.index
        ? mesh.geometry.toNonIndexed()
        : mesh.geometry;
    const at = g?.getAttribute('position');
    const tone = g?.getAttribute('color');
    materials.forEach((material, i) => {
      if (!material.visible) return;
      const lamp = (material as MeshBasicMaterial).isMeshBasicMaterial
        ? (material as MeshBasicMaterial).color
        : null;
      const key = lamp ? lamps : material;
      let pile = piles.get(key);
      if (!pile) {
        pile = { material: key, isLight: lamp !== null, p: [], n: [], c: [], bit: [], s: [] };
        piles.set(key, pile);
      }
      if (isBox(mesh)) {
        const many = mesh as InstancedMesh;
        for (let k = 0; k < many.count; k++) {
          many.getMatrixAt(k, one);
          one.premultiply(local);
          const corners: number[] = [];
          const size = (many.geometry as { type?: string }).type === 'BoxGeometry';
          many.geometry.computeBoundingBox();
          const box = many.geometry.boundingBox!;
          for (let j = 0; j < BOX.length; j += 3) {
            v.fromArray(BOX, j);
            if (size) v.multiply(new Vector3().subVectors(box.max, box.min));
            v.applyMatrix4(one);
            corners.push(v.x, v.y, v.z);
          }
          if (many.instanceColor) many.getColorAt(k, tint);
          else tint.setScalar(1);
          if (lamp) tint.multiply(lamp);
          const colors: number[] = [];
          for (let j = 0; j < corners.length / 3; j++) colors.push(tint.r, tint.g, tint.b);
          const { partOf } = many.userData as { partOf?: { size: Vector3; y: number } };
          const outer: number[] = [];
          for (let j = 0; partOf && j < BOX.length; j += 3) {
            v.fromArray(BOX, j).multiply(partOf.size);
            v.y -= partOf.y;
            v.applyMatrix4(one);
            outer.push(v.x, v.y, v.z);
          }
          lay(
            pile,
            corners,
            colors,
            breaks,
            lamp ? undefined : finer,
            partOf ? outer : undefined,
            undefined,
            mesh.userData.kind,
          );
        }
        return;
      }
      const groups = materials.length > 1 ? mesh.geometry.groups : [{ start: 0, count: at!.count }];
      for (const group of groups) {
        if (materials.length > 1 && (group as { materialIndex?: number }).materialIndex !== i)
          continue;
        const corners: number[] = [];
        const colors: number[] = [];
        const own = HULLS ? g!.getAttribute('aPlate') : undefined;
        const fine: Fine | undefined = own ? { n: [], c: [], s: [] } : undefined;
        for (let j = group.start; fine && j < group.start + group.count; j++) {
          v.fromBufferAttribute(g!.getAttribute('normal'), j).transformDirection(local);
          fine.n.push(v.x, v.y, v.z);
          for (let k = 0; k < 3; k++)
            fine.c.push(tone!.getComponent(j, k) * (lamp ? [lamp.r, lamp.g, lamp.b][k]! : 1));
          for (let k = 0; k < 4; k++) fine.s.push(own!.getComponent(j, k));
        }
        for (let j = group.start; j < group.start + group.count; j++) {
          v.fromBufferAttribute(at!, j).applyMatrix4(local);
          corners.push(v.x, v.y, v.z);
          if (lamp) colors.push(lamp.r, lamp.g, lamp.b);
          else if (tone) colors.push(tone.getX(j), tone.getY(j), tone.getZ(j));
        }
        lay(
          pile,
          corners,
          colors.length > 0 ? colors : null,
          breaks,
          lamp ? undefined : finer,
          undefined,
          fine,
          mesh.userData.kind,
        );
      }
    });
  });
  return [...piles.values()].map(({ material, isLight, p, n, c: color, bit, s }) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(p, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(n, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
    if (breaks) geometry.setAttribute('aBit', new Float32BufferAttribute(bit, 4));
    if (HULLS) geometry.setAttribute('aPlate', new Float32BufferAttribute(s, 4));
    return { geometry, material, isLight };
  });
}
