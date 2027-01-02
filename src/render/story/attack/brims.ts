import { type BufferAttribute, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { BREAKS } from './script';

/**
 * Where the ship parts, its ends are no straight line between plates. The metal has run back from them in round bays,
 * and along the edge of each bay it has pulled itself into a thick round rim, as liquid does without weight.
 */
export const TUNING = {
  /** How far back the bays reach, how large they are, and how uneven their edge is. */
  bays: { deep: 2.2, size: 1.5, from: 0.3, to: 0.7, uneven: 0.25, finer: 2.9 },
  /** Seconds from the break until the metal has run back. */
  runs: 1,
  /**
   * The rim: how thick at least, how much more, how much a bead adds, its corners, how short its pieces are, and how
   * squarely a face must look outward and how long it must be to have one.
   */
  rim: { thin: 0.05, more: 0.05, bead: 0.08, round: 6, step: 0.4, out: 0.6, least: 0.45 },
  /** How far the heat reaches from the edge into the plates, how hot the edge is, and how fast it cools. */
  heat: { far: 0.3, edge: 1.14, cools: 0.015, seen: 0.6, most: 0.94 },
} as const;
/** No bay reaches further back than this. */
export const DEEPEST = TUNING.bays.deep + TUNING.bays.uneven;

const n = (x: number) => x.toFixed(4);
const [FORE, AFT] = BREAKS;
/** How far a place is from the end of its own part. Below 0 it stands out over the end. */
export function fromEnd(z: number, piece: number): number {
  if (piece === 0) return FORE - z;
  if (piece === 2 || piece === 5) return z - AFT;
  return piece === 1 ? Math.min(z - FORE, AFT - z) : AFT - z;
}
const ease = (f: number) => f * f * (3 - 2 * f);
/** Smooth noise from the ship's own grid of 32 numbers a side: the same as the shader reads. */
export function soft(grid: ArrayLike<number>, x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [fx, fy, fz] = [ease(x - i), ease(y - j), ease(z - k)];
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    const w = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (d ? fz : 1 - fz);
    // 32 numbers a side, over and over.
    sum += w * grid[(((k + d) & 31) * 32 + ((j + b) & 31)) * 32 + ((i + a) & 31)]!;
  }
  return sum / 255;
}
/** How far the metal has run back at a place, once it is over. The place along the ship hardly counts, so nothing is left afloat. */
export function ranBack(grid: ArrayLike<number>, x: number, y: number, z: number): number {
  const { deep, size, from, to, uneven, finer } = TUNING.bays;
  const k = Math.min(
    1,
    Math.max(0, (soft(grid, x * size, y * size, z * 0.08 + 9) - from) / (to - from)),
  );
  const f = size * finer;
  return deep * k * k * (3 - 2 * k) + uneven * soft(grid, x * f, y * f, z * 0.08 + 21);
}
/** The same in the shader. `ran7` is above 0 where the metal is gone, and as far below 0 as the edge is away. */
export const PARTED = `
  // When the nose, the stern and the right hull part from the rest, and whether that is the newer film.
  uniform vec4 uBreak;
  float soft7(vec3 x) { vec3 i = floor(x), f = x - i; return textureLod(tGrain, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0, 0.0).r; }
  float fromEnd7(float z, float piece) {
    if (piece < 0.5) return ${n(FORE)} - z;
    if (piece > 4.5 || (piece > 1.5 && piece < 2.5)) return z - ${n(AFT)};
    return piece < 1.5 ? min(z - ${n(FORE)}, ${n(AFT)} - z) : ${n(AFT)} - z;
  }
  float broke7(vec3 p, float piece) {
    if (piece < 0.5 || (piece < 1.5 && p.z < 1.0)) return uT - uBreak.x;
    return uT - ((piece > 3.5 && piece < 4.5) || (piece > 1.5 && piece < 2.5 && p.x > 2.6) ? uBreak.z : uBreak.y);
  }
  float ran7(vec3 p, float piece, float age) {
    float gap = fromEnd7(p.z, piece); if (age <= 0.0 || gap > ${n(DEEPEST + 1)}) return -9.0;
    float grown = smoothstep(0.0, ${n(TUNING.runs)}, age);
    return grown * (${n(TUNING.bays.deep)} * smoothstep(${n(TUNING.bays.from)}, ${n(TUNING.bays.to)}, soft7(vec3(p.xy * ${n(TUNING.bays.size)}, p.z * 0.08 + 9.0))) + ${n(TUNING.bays.uneven)} * soft7(vec3(p.xy * ${n(TUNING.bays.size * TUNING.bays.finer)}, p.z * 0.08 + 21.0))) - gap;
  }`;
/** How hot the metal is so far from the edge: it falls off evenly into dark metal. Some places stay hot longer. */
export const HEAT7 = `float heat7(float far, float age, vec3 p) {
    return min(${n(TUNING.heat.most)}, ${n(TUNING.heat.edge)} * exp(-max(0.0, far) / ${n(TUNING.heat.far)}) * exp(-age * ${n(TUNING.heat.cools)}) * (${n(TUNING.heat.seen)} + ${n(1 - TUNING.heat.seen)} * 1.6 * soft7(p * 0.9 + 5.0)));
  }`;

/** The two faces of each side of a bar: which end, and which corner. */
const FACES = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [0, 1],
] as const;
/** The edge of a bay comes nearer by no more than this for each unit along the hull. */
const STEEP = 5;

/** The rims: along the edge of every bay a round bar, which lies where the plates end. */
export function brims(hull: readonly BufferGeometry[], grid: ArrayLike<number>): BufferGeometry {
  const [at, out, bit, piece]: [number[], number[], number[], number[]] = [[], [], [], []];
  const { thin, more, bead, round, step, out: squarely, least } = TUNING.rim;
  const left = (p: Vector3, k: number) => ranBack(grid, p.x, p.y, p.z) - fromEnd(p.z, k);
  const [flat, run, a, b, e2, d] = [0, 0, 0, 0, 0, 0].map(() => new Vector3()) as [
    Vector3,
    Vector3,
    Vector3,
    Vector3,
    Vector3,
    Vector3,
  ];
  const lay = (
    p: readonly [Vector3, Vector3, Vector3],
    k: number,
    bits: BufferAttribute,
    i: number,
  ) => {
    const f = p.map((v) => left(v, k));
    const ends: Vector3[] = [];
    for (let j = 0; j < 3; j++) {
      let [lo, hi, was, now] = [p[j]!, p[(j + 1) % 3]!, f[j]!, f[(j + 1) % 3]!];
      if (was > 0 === now > 0) continue;
      // The same edge belongs to two faces. Both must find the same point.
      if (was > 0) [lo, hi, was, now] = [hi, lo, now, was];
      let [from, to] = [0, 1];
      for (let halved = 0; halved < 7; halved++) {
        const mid = (from + to) / 2;
        if (left(d.lerpVectors(lo, hi, mid), k) > 0) to = mid;
        else from = mid;
      }
      ends.push(new Vector3().lerpVectors(lo, hi, from));
    }
    if (ends.length !== 2 || ends[0]!.distanceToSquared(ends[1]!) < 1e-6) return;
    run.subVectors(ends[1]!, ends[0]!).normalize();
    e2.crossVectors(run, flat);
    const thick = ends.map(
      (q) =>
        thin +
        more * soft(grid, q.x * 1.9, q.y * 1.9, q.z * 1.9 + 3) +
        bead * Math.max(0, soft(grid, q.x * 4.3, q.y * 4.3, q.z * 4.3) - 0.62) * 2.6,
    );
    const corner = (end: number, turn: number) => {
      const w = (turn / round) * Math.PI * 2;
      const { x, y, z } = ends[end]!;
      at.push(x, y, z);
      d.copy(flat).multiplyScalar(Math.cos(w)).addScaledVector(e2, Math.sin(w));
      d.multiplyScalar(thick[end]!);
      out.push(d.x, d.y, d.z);
      bit.push(bits.getX(i), bits.getY(i), bits.getZ(i), bits.getW(i));
      piece.push(k);
    };
    for (let t = 0; t < round; t++) for (const [end, on] of FACES) corner(end, t + on);
  };
  /** Cuts a face smaller where the edge of a bay may run through it. */
  const cut = (
    p: readonly [Vector3, Vector3, Vector3],
    k: number,
    bits: BufferAttribute,
    i: number,
  ) => {
    const [x, y, z] = p;
    const long = Math.max(x.distanceTo(y), y.distanceTo(z), z.distanceTo(x));
    if (long <= step) {
      lay(p, k, bits, i);
      return;
    }
    const near = p.map((v) => left(v, k));
    if (Math.min(...near) > long * STEEP || Math.max(...near) < -long * STEEP) return;
    const half = (v: Vector3, w: Vector3) => new Vector3().addVectors(v, w).multiplyScalar(0.5);
    const [xy, yz, zx] = [half(x, y), half(y, z), half(z, x)];
    cut([x, xy, zx], k, bits, i);
    cut([xy, y, yz], k, bits, i);
    cut([zx, yz, z], k, bits, i);
    cut([xy, yz, zx], k, bits, i);
  };
  for (const g of hull) {
    const place = g.getAttribute('position') as BufferAttribute;
    const bits = g.getAttribute('aBit') as BufferAttribute;
    const pieces = g.getAttribute('aPiece') as BufferAttribute;
    for (let i = 0; i < place.count; i += 3) {
      const k = pieces.getX(i);
      // Frames and rooms are thin: they end as they are, and only the hull's own thick skin has a rim.
      if (bits.getW(i) > 1.5) continue;
      const far = [0, 1, 2].map((j) => fromEnd(place.getZ(i + j), k));
      if (Math.min(...far) > DEEPEST || Math.max(...far) < 0) continue;
      const p = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(place, i + j)) as [
        Vector3,
        Vector3,
        Vector3,
      ];
      if (Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])) < least)
        continue;
      flat.crossVectors(a.subVectors(p[1], p[0]), b.subVectors(p[2], p[0])).normalize();
      const [x, y] = [p[0].x - (k === 3 ? -4.4 : k === 4 ? 3.9 : 0), p[0].y];
      if (Math.abs(flat.x * x + flat.y * y) / Math.hypot(x, y, 0.01) < squarely) continue;
      cut(p, k, bits, i);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new Float32BufferAttribute(out, 3));
  g.setAttribute('aBit', new Float32BufferAttribute(bit, 4));
  g.setAttribute('aPiece', new Float32BufferAttribute(piece, 1));
  return g;
}
