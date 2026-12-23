/**
 * Special-relativity helpers with c = 1. Formulas: docs/plan/05-relativity-spec.md sections 2 and 3.
 *
 * Every `out` parameter may be the same object as an input. Finite input never gives NaN, and no
 * returned speed ever reaches 1.
 */
import type { Vec2, Vec3 } from '@/contracts/math';
import { asinh, atanh, clamp, cos, hypot, sin, sinh, tanh } from './dmath';

/** Fastest frame or observer velocity accepted. gamma is about 707 here; the game stays below 20. */
export const BETA_MAX = 0.999999;
/**
 * Cap for the velocity of an object, as opposed to a frame. It is much closer to 1 than BETA_MAX because
 * adding two legal velocities can exceed BETA_MAX, and clamping that sum would break subVel(addVel(v)) = v.
 */
const OBJECT_BETA_MAX = 1 - 1e-12;
/** Frames slower than this count as being at rest. */
const BETA_REST = 1e-12;

const gammaFromSq = (betaSq: number): number => 1 / Math.sqrt(1 - betaSq);
/** Factor that shortens a vector of squared length `lenSq` to at most `max`. */
const capFactor = (lenSq: number, max: number): number =>
  lenSq > max * max ? max / Math.sqrt(lenSq) : 1;

export function gamma(beta: number): number {
  const b = clamp(beta, -BETA_MAX, BETA_MAX);
  return gammaFromSq(b * b);
}

export function betaOfW(w: number): number {
  return clamp(tanh(w), -OBJECT_BETA_MAX, OBJECT_BETA_MAX);
}

export function wOfBeta(beta: number): number {
  return atanh(clamp(beta, -BETA_MAX, BETA_MAX));
}

export function wOfP(px: number, py: number): number {
  return asinh(hypot(px, py));
}

export function betaOfP(p: Vec2, out: Vec2): Vec2 {
  const pSq = p.x * p.x + p.y * p.y;
  const k = 1 / Math.sqrt(1 + pSq);
  const s = k * capFactor(pSq * k * k, OBJECT_BETA_MAX);
  out.x = p.x * s;
  out.y = p.y * s;
  return out;
}

export function pOfBeta(beta: Vec2, out: Vec2): Vec2 {
  const cap = capFactor(beta.x * beta.x + beta.y * beta.y, BETA_MAX);
  const x = beta.x * cap;
  const y = beta.y * cap;
  const g = gammaFromSq(x * x + y * y);
  out.x = x * g;
  out.y = y * g;
  return out;
}

/** Velocity (vx, vy) as seen after adding the frame velocity (ux, uy). */
function compose(ux: number, uy: number, vx: number, vy: number, out: Vec2): Vec2 {
  const vCap = capFactor(vx * vx + vy * vy, OBJECT_BETA_MAX);
  const bx = vx * vCap;
  const by = vy * vCap;
  const uCap = capFactor(ux * ux + uy * uy, BETA_MAX);
  const ax = ux * uCap;
  const ay = uy * uCap;
  const uSq = ax * ax + ay * ay;
  if (uSq < BETA_REST * BETA_REST) {
    out.x = bx;
    out.y = by;
    return out;
  }
  // The spec's parallel/perpendicular split without normalising u:
  // v'par + v'perp / g = v' / g + u (u.v') g / (1 + g), since (1 - 1/g) / u^2 = g / (1 + g).
  const g = gammaFromSq(uSq);
  const d = ax * bx + ay * by;
  const along = 1 + (d * g) / (1 + g);
  const inv = 1 / (1 + d);
  const x = (ax * along + bx / g) * inv;
  const y = (ay * along + by / g) * inv;
  const cap = capFactor(x * x + y * y, OBJECT_BETA_MAX);
  out.x = x * cap;
  out.y = y * cap;
  return out;
}

export function addVel(u: Vec2, vPrime: Vec2, out: Vec2): Vec2 {
  return compose(u.x, u.y, vPrime.x, vPrime.y, out);
}

export function subVel(u: Vec2, v: Vec2, out: Vec2): Vec2 {
  return compose(-u.x, -u.y, v.x, v.y, out);
}

/** Aberration for an observer moving at (bx, by, bz). */
function aberrateBy(d: Vec3, bx: number, by: number, bz: number, out: Vec3): Vec3 {
  const cap = capFactor(bx * bx + by * by + bz * bz, BETA_MAX);
  const x = bx * cap;
  const y = by * cap;
  const z = bz * cap;
  const bSq = x * x + y * y + z * z;
  if (bSq < BETA_REST * BETA_REST) {
    out.x = d.x;
    out.y = d.y;
    out.z = d.z;
    return out;
  }
  // Same rearrangement as in `compose`. The spec divides by 1 + beta.d, which is exactly the length of
  // this vector, so normalising is equivalent and also removes the rounding error of a tiny divisor.
  const g = gammaFromSq(bSq);
  const along = 1 + ((x * d.x + y * d.y + z * d.z) * g) / (1 + g);
  const ox = d.x / g + x * along;
  const oy = d.y / g + y * along;
  const oz = d.z / g + z * along;
  const inv = 1 / Math.sqrt(ox * ox + oy * oy + oz * oz);
  out.x = ox * inv;
  out.y = oy * inv;
  out.z = oz * inv;
  return out;
}

export function aberrate(dirRest: Vec3, betaVec: Vec3, out: Vec3): Vec3 {
  return aberrateBy(dirRest, betaVec.x, betaVec.y, betaVec.z, out);
}

export function unaberrate(dirApparent: Vec3, betaVec: Vec3, out: Vec3): Vec3 {
  return aberrateBy(dirApparent, -betaVec.x, -betaVec.y, -betaVec.z, out);
}

export function doppler(dirRest: Vec3, betaVec: Vec3): number {
  const { x, y, z } = betaVec;
  const bSq = x * x + y * y + z * z;
  const cap = capFactor(bSq, BETA_MAX);
  const along = (x * dirRest.x + y * dirRest.y + z * dirRest.z) * cap;
  return gammaFromSq(bSq * cap * cap) * (1 + along);
}

/**
 * Boosts proper velocity instead of evaluating the spec's cosh identities: recovering a rapidity from
 * cosh w loses half the digits near w = 0, which is where a ship that matches the body's speed ends up.
 */
export function slingGain(wIn: number, phi: number, alphaIn: number, alphaOut: number): number {
  const bodyP = sinh(phi);
  const bodyG = Math.sqrt(1 + bodyP * bodyP);
  const inP = sinh(wIn);
  const inG = Math.sqrt(1 + inP * inP);
  const relP = hypot(bodyG * inP * cos(alphaIn) - bodyP * inG, inP * sin(alphaIn));
  const relG = Math.sqrt(1 + relP * relP);
  const outP = hypot(bodyG * relP * cos(alphaOut) + bodyP * relG, relP * sin(alphaOut));
  return asinh(outP) - wIn;
}
