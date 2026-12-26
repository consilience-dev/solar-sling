import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

/** Soft shapes given as distances, joined smoothly, and the skin round them. All plain functions of a place. */
export type Field = (x: number, y: number, z: number) => number;
export type P3 = readonly [number, number, number];

export const ball =
  ([a, b, c]: P3, r: number): Field =>
  (x, y, z) =>
    Math.hypot(x - a, y - b, z - c) - r;
export const egg = ([a, b, c]: P3, [p, q, s]: P3): Field => {
  return (x, y, z) => {
    const [u, v, w] = [x - a, y - b, z - c];
    const k0 = Math.hypot(u / p, v / q, w / s);
    const k1 = Math.hypot(u / (p * p), v / (q * q), w / (s * s));
    return k1 < 1e-9 ? -Math.min(p, q, s) : (k0 * (k0 - 1)) / k1;
  };
};
/** A limb: from one ball to another. */
export const limb = (a: P3, b: P3, r1: number, r2: number): Field => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  return (x, y, z) => {
    const [u, v, w] = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(1, Math.max(0, (u * d[0] + v * d[1] + w * d[2]) / l2));
    return Math.hypot(u - d[0] * t, v - d[1] * t, w - d[2] * t) - (r1 + (r2 - r1) * t);
  };
};
/** The same on both sides, with no crease where they meet. */
export const both =
  (f: Field): Field =>
  (x, y, z) =>
    f(Math.sqrt(x * x + 1.6e-5), y, z);
export const join = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const carve = (a: number, b: number, k: number) => -join(-a, b, k);
/** Many shapes in one, each with its own softness. */
export const blend =
  (parts: readonly (readonly [Field, number])[]): Field =>
  (x, y, z) => {
    let d = parts[0]![0](x, y, z);
    for (let i = 1; i < parts.length; i++) d = join(d, parts[i]![0](x, y, z), parts[i]![1]);
    return d;
  };

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
export const noise: Field = (x, y, z) => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const row = (b: number, c: number) => {
    const a = hash(i, j + b, k + c);
    return a + (hash(i + 1, j + b, k + c) - a) * u;
  };
  const [p, q] = [row(0, 0) + (row(1, 0) - row(0, 0)) * v, row(0, 1) + (row(1, 1) - row(0, 1)) * v];
  return p + (q - p) * w;
};

const BLOCK = 8;
/** The skin where the field is zero, in cells of `step`, between two corners. */
export function skin(f: Field, low: P3, high: P3, step: number): BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((high[i]! - low[i]!) / step / BLOCK) * BLOCK + 1) as [
    number,
    number,
    number,
  ];
  const [nx, ny, nz] = n;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const live: P3[] = [];
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const far = BLOCK * step * 1.15;
  for (let k = 0; k < nz - 1; k += BLOCK)
    for (let j = 0; j < ny - 1; j += BLOCK)
      for (let i = 0; i < nx - 1; i += BLOCK) {
        const c = f(low[0] + (i + 4) * step, low[1] + (j + 4) * step, low[2] + (k + 4) * step);
        if (Math.abs(c) > far) {
          if (c < 0)
            for (let c2 = 0; c2 <= BLOCK; c2++)
              for (let b = 0; b <= BLOCK; b++)
                for (let a = 0; a <= BLOCK; a++)
                  if (grid[at(i + a, j + b, k + c2)] === 1) grid[at(i + a, j + b, k + c2)] = -1;
          continue;
        }
        live.push([i, j, k]);
        for (let c2 = 0; c2 <= BLOCK; c2++)
          for (let b = 0; b <= BLOCK; b++)
            for (let a = 0; a <= BLOCK; a++) {
              const q = at(i + a, j + b, k + c2);
              grid[q] = f(
                low[0] + (i + a) * step,
                low[1] + (j + b) * step,
                low[2] + (k + c2) * step,
              );
            }
      }
  const names = new Map<number, number>();
  const p: number[] = [];
  const index: number[] = [];
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2] as const);
  const edges: [number, number][] = [];
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b]);
  const v = new Float32Array(8);
  for (const [i0, j0, k0] of live)
    for (let k = k0; k < k0 + BLOCK; k++)
      for (let j = j0; j < j0 + BLOCK; j++)
        for (let i = i0; i < i0 + BLOCK; i++) {
          let inside = 0;
          corner.forEach(([a, b, c], q) => {
            v[q] = grid[at(i + a, j + b, k + c)]!;
            if (v[q]! < 0) inside++;
          });
          if (inside === 0 || inside === 8) continue;
          let [x, y, z, m] = [0, 0, 0, 0];
          for (const [a, b] of edges) {
            if (v[a]! < 0 === v[b]! < 0) continue;
            const t = v[a]! / (v[a]! - v[b]!);
            const [ca, cb] = [corner[a]!, corner[b]!];
            x += ca[0] + (cb[0] - ca[0]) * t;
            y += ca[1] + (cb[1] - ca[1]) * t;
            z += ca[2] + (cb[2] - ca[2]) * t;
            m++;
          }
          names.set(at(i, j, k), p.length / 3);
          p.push(
            low[0] + (i + x / m) * step,
            low[1] + (j + y / m) * step,
            low[2] + (k + z / m) * step,
          );
        }
  const steps = [1, nx, nx * ny] as const;
  for (const q of names.keys())
    for (let axis = 0; axis < 3; axis++) {
      const [s, u, w] = [steps[axis]!, steps[(axis + 1) % 3]!, steps[(axis + 2) % 3]!];
      const [a, b] = [grid[q]! < 0, grid[q + s]! < 0];
      if (a === b) continue;
      const face = [names.get(q), names.get(q - u), names.get(q - u - w), names.get(q - w)];
      if (face.some((t) => t === undefined)) continue;
      const [c0, c1, c2, c3] = face as [number, number, number, number];
      if (a) index.push(c0, c1, c2, c0, c2, c3);
      else index.push(c0, c2, c1, c0, c3, c2);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  const e = step * 0.6;
  const normal = new Float32Array(p.length);
  const d = new Vector3();
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
    d.set(
      f(x + e, y, z) - f(x - e, y, z),
      f(x, y + e, z) - f(x, y - e, z),
      f(x, y, z + e) - f(x, y, z - e),
    ).normalize();
    normal.set([d.x, d.y, d.z], i);
  }
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}
