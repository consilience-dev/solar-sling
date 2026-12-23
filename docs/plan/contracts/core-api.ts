import type { Vec2, Vec3 } from './math';

/**
 * Signatures that src/core must export. F0 ships stubs, F1 ships the real implementations.
 * Everything here is pure and deterministic across JS engines.
 */

/** src/core/dmath.ts: deterministic replacements for native transcendental functions (abs error <= 1e-12 on the game's ranges). */
export interface DMathApi {
  sin(x: number): number;
  cos(x: number): number;
  tan(x: number): number;
  atan2(y: number, x: number): number;
  asin(x: number): number;
  acos(x: number): number;
  exp(x: number): number;
  log(x: number): number;
  pow(x: number, y: number): number;
  sinh(x: number): number;
  cosh(x: number): number;
  tanh(x: number): number;
  asinh(x: number): number;
  atanh(x: number): number;
  hypot(x: number, y: number): number;
  /** Wrap an angle to (-PI, PI]. */
  wrapPi(a: number): number;
  clamp(x: number, lo: number, hi: number): number;
  lerp(a: number, b: number, t: number): number;
  smoothstep(e0: number, e1: number, x: number): number;
}

/** src/core/prng.ts */
export interface Rng {
  /** Next unsigned 32-bit integer. */
  u32(): number;
  /** Uniform in [0, 1). */
  float(): number;
  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number;
  /** Uniform integer in [lo, hi] inclusive. */
  int(lo: number, hi: number): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** Index chosen with probability proportional to weights. */
  weighted(weights: readonly number[]): number;
  /** Gaussian sample (Box-Muller using dmath). */
  normal(mean?: number, sd?: number): number;
  /** In-place Fisher-Yates. */
  shuffle<T>(items: T[]): T[];
  /** Independent child stream; does not advance this stream. */
  fork(label: string | number): Rng;
}
export interface PrngApi {
  makeRng(seed: number): Rng;
  /** Stable 32-bit seed derived from a parent seed and labels, e.g. derive(runSeed, 'system', nodeId). */
  derive(seed: number, ...labels: Array<string | number>): number;
  /** 32-bit FNV-1a of a string (for seed codes such as daily dates). */
  hashString(s: string): number;
}

/** src/core/lorentz.ts: special relativity helpers with c = 1. Spec: 05-relativity-spec.md §2. */
export interface LorentzApi {
  gamma(beta: number): number;
  betaOfW(w: number): number;
  wOfBeta(beta: number): number;
  /** Rapidity of a 2D proper-velocity vector: asinh(|p|). */
  wOfP(px: number, py: number): number;
  /** beta vector from proper velocity: p / sqrt(1 + |p|^2). */
  betaOfP(p: Vec2, out: Vec2): Vec2;
  /** proper velocity from beta vector: beta * gamma. */
  pOfBeta(beta: Vec2, out: Vec2): Vec2;
  /**
   * Relativistic velocity addition. Frame S' moves with velocity u (beta units) in frame S.
   * Given an object's velocity vPrime in S', returns its velocity in S.
   */
  addVel(u: Vec2, vPrime: Vec2, out: Vec2): Vec2;
  /** Inverse of addVel: given velocity v in S, returns the velocity in S' (which moves with u in S). */
  subVel(u: Vec2, v: Vec2, out: Vec2): Vec2;
  /**
   * Relativistic aberration. dirRest: unit vector from observer to source in the rest frame of the scene.
   * betaVec: observer velocity in that frame. Returns the unit apparent direction in the observer's frame.
   */
  aberrate(dirRest: Vec3, betaVec: Vec3, out: Vec3): Vec3;
  /** Inverse aberration (apparent direction to rest-frame direction). */
  unaberrate(dirApparent: Vec3, betaVec: Vec3, out: Vec3): Vec3;
  /** Doppler factor D = f_observed / f_emitted for a source in rest-frame direction dirRest. D = gamma (1 + beta . dirRest). */
  doppler(dirRest: Vec3, betaVec: Vec3): number;
  /**
   * Rapidity change of an ideal tether slingshot around a body moving with rapidity phi,
   * for a ship of rapidity wIn. alphaIn / alphaOut: angle between the body's velocity and the ship's
   * velocity before / after, both measured in the system frame on the way in and in the body frame on the way out
   * (exact definition in 03-transit-spec §6). Exact, not the ultra-relativistic approximation.
   */
  slingGain(wIn: number, phi: number, alphaIn: number, alphaOut: number): number;
}
