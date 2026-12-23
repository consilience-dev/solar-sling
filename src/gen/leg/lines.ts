import type { Vec3 } from '@/contracts/math';
import { clamp, cos, lerp, sin } from '@/core/dmath';

export function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export function unit(v: Vec3): Vec3 {
  const k = 1 / Math.sqrt(dot(v, v));
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});

/** Moves `reach` sideways at `angle` (0 = east, a quarter turn = north) and `dz` ahead. */
export const offset = (p: Vec3, reach: number, angle: number, dz = 0): Vec3 => ({
  x: p.x + reach * cos(angle),
  y: p.y + reach * sin(angle),
  z: p.z + dz,
});

/** Point of the segment a..b nearest to `p`, as a fraction of its length. */
export function nearestOnSegment(a: Vec3, b: Vec3, p: Vec3): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const along = (p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz;
  return clamp(along / (dx * dx + dy * dy + dz * dz), 0, 1);
}

export const distanceToSegment = (a: Vec3, b: Vec3, p: Vec3): number =>
  distance(p, mix(a, b, nearestOnSegment(a, b, p)));

/** Shortest distance between the segments a..b and p..q. */
export function segmentDistance(a: Vec3, b: Vec3, p: Vec3, q: Vec3): number {
  // The nearest points are either inside both segments, or one of them is an end.
  const least = Math.min(
    distanceToSegment(a, b, p),
    distanceToSegment(a, b, q),
    distanceToSegment(p, q, a),
    distanceToSegment(p, q, b),
  );
  const u = minus(b, a);
  const v = minus(q, p);
  const w = minus(a, p);
  const [uu, uv, vv, uw, vw] = [dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w)];
  const spread = uu * vv - uv * uv;
  if (spread <= 0) return least;
  const s = (uv * vw - vv * uw) / spread;
  const t = (uu * vw - uv * uw) / spread;
  const isInside = s > 0 && s < 1 && t > 0 && t < 1;
  return isInside ? Math.min(least, distance(mix(a, b, s), mix(p, q, t))) : least;
}
