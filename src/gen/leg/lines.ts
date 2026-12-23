import type { Vec3 } from '@/contracts/math';
import { clamp, cos, lerp, sin } from '@/core/dmath';

export function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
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
