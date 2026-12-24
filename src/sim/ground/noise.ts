import { cos, sin } from '@/core/dmath';

/** Pieces that ground is made of. Each returns its height and adds its slope, so that later pieces can follow it. */

/** A height and its slope along the three axes, for each unit of the place asked about. */
export interface Slope {
  h: number;
  x: number;
  y: number;
  z: number;
}
export const newSlope = (): Slope => ({ h: 0, x: 0, y: 0, z: 0 });

/** The same number for the same cell, in every engine. */
export function hash(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^
    Math.imul(y | 0, 0x165667b1) ^
    Math.imul(z | 0, 0x1b873593) ^
    Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const UNIT = 1 / 4294967296;

/** Twelve edges of a cube, and four of them again: the directions of the slopes in the cells' corners. */
const GX = new Float64Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0]);
const GY = new Float64Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1]);
const GZ = new Float64Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1]);

/** Smooth noise between about -1 and 1 with a cell of 1, and its slope. */
export function noise(px: number, py: number, pz: number, seed: number, out: Slope): number {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const iz = Math.floor(pz);
  const x = px - ix;
  const y = py - iy;
  const z = pz - iz;
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const w = z * z * z * (z * (z * 6 - 15) + 10);
  const du = 30 * x * x * (x * (x - 2) + 1);
  const dv = 30 * y * y * (y * (y - 2) + 1);
  const dw = 30 * z * z * (z * (z - 2) + 1);
  let h = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let c = 0; c < 8; c++) {
    const cx = c & 1;
    const cy = (c >> 1) & 1;
    const cz = c >> 2;
    const g = hash(ix + cx, iy + cy, iz + cz, seed) & 15;
    const gx = GX[g]!;
    const gy = GY[g]!;
    const gz = GZ[g]!;
    const n = gx * (x - cx) + gy * (y - cy) + gz * (z - cz);
    const a = cx ? u : 1 - u;
    const b = cy ? v : 1 - v;
    const d = cz ? w : 1 - w;
    const abd = a * b * d;
    h += n * abd;
    sx += gx * abd + n * (cx ? du : -du) * b * d;
    sy += gy * abd + n * (cy ? dv : -dv) * a * d;
    sz += gz * abd + n * (cz ? dw : -dw) * a * b;
  }
  out.h = h;
  out.x = sx;
  out.y = sy;
  out.z = sz;
  return h;
}

const TUNING = {
  crater: {
    /** Radius as a share of its cell, from and to, and how far from the cell's middle it may lie. */
    radius: [0.16, 0.42] as const,
    shift: 0.22,
    /** Depth and rim as shares of the radius, for a fresh one. */
    depth: 0.34,
    rim: 0.07,
    /** Nothing is left of its blanket beyond so many radii. */
    reach: 1.9,
  },
  /** How far from its cell's middle a gully's line may pass, in cells. */
  gullyShift: 0.35,
};

/**
 * One size of crater, with a cell of 1: at most one in a cell. `share` is how many cells have one. Returns the height in
 * cells, and writes its slope.
 */
export function craters(
  px: number,
  py: number,
  pz: number,
  /** Straight up: only distance along the ground counts. */
  up: readonly [number, number, number],
  seed: number,
  share: number,
  out: Slope,
): number {
  const { radius, shift, depth, rim, reach } = TUNING.crater;
  out.h = out.x = out.y = out.z = 0;
  const bx = Math.floor(px - 0.5);
  const by = Math.floor(py - 0.5);
  const bz = Math.floor(pz - 0.5);
  for (let c = 0; c < 8; c++) {
    const cx = bx + (c & 1);
    const cy = by + ((c >> 1) & 1);
    const cz = bz + (c >> 2);
    const h = hash(cx, cy, cz, seed);
    if (h * UNIT >= share) continue;
    const j = Math.imul(h, 0x2545f491) >>> 0;
    const dx = px - (cx + 0.5 + shift * ((j & 255) / 127.5 - 1));
    const dy = py - (cy + 0.5 + shift * (((j >>> 8) & 255) / 127.5 - 1));
    const dz = pz - (cz + 0.5 + shift * (((j >>> 16) & 255) / 127.5 - 1));
    const off = dx * up[0] + dy * up[1] + dz * up[2];
    // A cell whose middle is not near the ground has its crater in the rock or in the sky.
    if (off > 0.5 || off <= -0.5) continue;
    const fx = dx - off * up[0];
    const fy = dy - off * up[1];
    const fz = dz - off * up[2];
    const old = (j >>> 24) / 255;
    const r = radius[0] + (radius[1] - radius[0]) * old * old;
    const d2 = (fx * fx + fy * fy + fz * fz) / (r * r);
    if (d2 >= reach * reach) continue;
    const d = Math.sqrt(d2);
    // Most are old: worn flat and half filled.
    const off2 = 4 * off * off;
    const level = 1 - off2 * off2;
    const age = ((j >>> 4) & 15) / 15;
    const fresh = level * (0.12 + 0.88 * age * age);
    let height: number;
    let slope: number;
    if (d < 1) {
      // A bowl with a flat floor up to its rim.
      const bowl = d2 * d2 * (3 - 2 * d2);
      height = -depth + (depth + rim) * bowl;
      slope = (depth + rim) * (12 * d2 * d - 12 * d2 * d2 * d);
    } else {
      const t = (reach - d) / (reach - 1);
      height = rim * t * t * t;
      slope = (-3 * rim * t * t) / (reach - 1);
    }
    out.h += height * r * fresh;
    if (d > 1e-9) {
      const k = (slope * fresh) / (d * r);
      out.x += fx * k;
      out.y += fy * k;
      out.z += fz * k;
    }
  }
  return out.h;
}

/**
 * One size of gully down a slope, with a cell of 1. Every cell has furrows that run straight down the slope there, and
 * neighbours blend. `sx, sy, sz` is the unit direction along the contour. Returns -1 in a gully to 1 on a spur.
 */
export function gullies(
  px: number,
  py: number,
  pz: number,
  sx: number,
  sy: number,
  sz: number,
  /** Furrows to a cell. */
  often: number,
  seed: number,
  out: Slope,
): number {
  const { gullyShift } = TUNING;
  const bx = Math.floor(px - 0.5);
  const by = Math.floor(py - 0.5);
  const bz = Math.floor(pz - 0.5);
  let sum = 0;
  let total = 0;
  let across = 0;
  for (let c = 0; c < 8; c++) {
    const cx = bx + (c & 1);
    const cy = by + ((c >> 1) & 1);
    const cz = bz + (c >> 2);
    const h = hash(cx, cy, cz, seed);
    const dx = px - cx - 0.5;
    const dy = py - cy - 0.5;
    const dz = pz - cz - 0.5;
    const far = dx * dx + dy * dy + dz * dz;
    if (far >= 1) continue;
    const near = 1 - far;
    const w = near * near * near;
    const at =
      (dx + gullyShift * ((h & 255) / 127.5 - 1)) * sx +
      (dy + gullyShift * (((h >>> 8) & 255) / 127.5 - 1)) * sy +
      (dz + gullyShift * (((h >>> 16) & 255) / 127.5 - 1)) * sz;
    const turn = 2 * Math.PI * often * at;
    sum += w * cos(turn);
    across -= w * sin(turn);
    total += w;
  }
  if (total === 0) {
    out.h = out.x = out.y = out.z = 0;
    return 0;
  }
  const k = (2 * Math.PI * often * across) / total;
  out.h = sum / total;
  out.x = sx * k;
  out.y = sy * k;
  out.z = sz * k;
  return out.h;
}
