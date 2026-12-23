import type { Vec2, Vec3 } from '@/contracts/math';
import { cos, sin } from './dmath';

/**
 * Vector helpers. Pass `out` in hot code to avoid allocating; it may be the same object as an input.
 * Without `out` a new vector is returned.
 */
export type { Vec2, Vec3 };

export const v2 = (x = 0, y = 0): Vec2 => ({ x, y });
export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

function set2(out: Vec2, x: number, y: number): Vec2 {
  out.x = x;
  out.y = y;
  return out;
}

function set3(out: Vec3, x: number, y: number, z: number): Vec3 {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export const add2 = (a: Vec2, b: Vec2, out = v2()): Vec2 => set2(out, a.x + b.x, a.y + b.y);
export const sub2 = (a: Vec2, b: Vec2, out = v2()): Vec2 => set2(out, a.x - b.x, a.y - b.y);
export const scale2 = (a: Vec2, s: number, out = v2()): Vec2 => set2(out, a.x * s, a.y * s);
export const dot2 = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
/** z component of the 3D cross product: positive when b is counter-clockwise from a. */
export const cross2 = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const len2 = (a: Vec2): number => Math.sqrt(dot2(a, a));
/** The zero vector normalizes to zero. */
export const norm2 = (a: Vec2, out = v2()): Vec2 => scale2(a, 1 / (len2(a) || 1), out);
/** Counter-clockwise rotation by `angle` radians. */
export function rot2(a: Vec2, angle: number, out = v2()): Vec2 {
  const c = cos(angle);
  const s = sin(angle);
  return set2(out, a.x * c - a.y * s, a.x * s + a.y * c);
}
export const lerp2 = (a: Vec2, b: Vec2, t: number, out = v2()): Vec2 =>
  set2(out, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
/** Distance between two points (not squared). */
export function dist2(a: Vec2, b: Vec2): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return Math.sqrt(x * x + y * y);
}

export const add3 = (a: Vec3, b: Vec3, out = v3()): Vec3 =>
  set3(out, a.x + b.x, a.y + b.y, a.z + b.z);
export const sub3 = (a: Vec3, b: Vec3, out = v3()): Vec3 =>
  set3(out, a.x - b.x, a.y - b.y, a.z - b.z);
export const scale3 = (a: Vec3, s: number, out = v3()): Vec3 =>
  set3(out, a.x * s, a.y * s, a.z * s);
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross3 = (a: Vec3, b: Vec3, out = v3()): Vec3 =>
  set3(out, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len3 = (a: Vec3): number => Math.sqrt(dot3(a, a));
/** The zero vector normalizes to zero. */
export const norm3 = (a: Vec3, out = v3()): Vec3 => scale3(a, 1 / (len3(a) || 1), out);
export const lerp3 = (a: Vec3, b: Vec3, t: number, out = v3()): Vec3 =>
  set3(out, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
/** Distance between two points (not squared). */
export function dist3(a: Vec3, b: Vec3): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  const z = a.z - b.z;
  return Math.sqrt(x * x + y * y + z * z);
}

// Names from the F0 scaffold, kept for items that started against it.
export { norm2 as normalize2, norm3 as normalize3, v2 as vec2, v3 as vec3 };
