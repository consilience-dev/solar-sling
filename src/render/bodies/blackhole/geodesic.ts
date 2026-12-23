/**
 * Light paths around a black hole, in units of the horizon radius. The shader (glsl/trace.glsl) uses
 * the same equations; this copy is the reference for tests and for the numbers in the shots.
 *
 * A ray stays in one plane, so its whole path is u(phi) = 1 / r with u'' = 1.5 u^2 - u. That is the
 * same orbit as d2x/dl2 = -1.5 h^2 x / r^5, but it steps evenly in angle, is exact at the disc
 * plane, and starts just as well from a camera at infinity (u = 0) as from a close one.
 */

/** Impact parameter of the shadow edge: 3 sqrt(3) / 2. */
export const SHADOW_RADIUS = 1.5 * Math.sqrt(3);

export interface Ray {
  /** 1 / distance of the observer, 0 for an orthographic camera. */
  u0: number;
  /** du / dphi at the observer, positive when looking inward. */
  w0: number;
}

/** Ray of impact parameter `b` that arrives at an observer at `distance` (may be Infinity). */
export function rayFor(b: number, distance: number): Ray {
  const u0 = 1 / distance;
  return { u0, w0: Math.sqrt(Math.max(0, 1 / (b * b) - u0 * u0 + u0 ** 3)) };
}

/** Ray at `angle` from the direction to the hole, for an observer at `distance`. */
export function rayAtAngle(angle: number, distance: number): Ray {
  const u0 = 1 / distance;
  return { u0, w0: (u0 * Math.cos(angle)) / Math.sin(angle) };
}

export const impactOf = ({ u0, w0 }: Ray): number => 1 / Math.sqrt(w0 * w0 + u0 * u0 - u0 ** 3);

/** Generous estimate of the angle a ray sweeps, used to size the steps. */
export function sweepEstimate(b: number): number {
  const x = SHADOW_RADIUS / b;
  if (x >= 1) {
    const y = 1 / x;
    const turns = -Math.log(Math.max(1 - y, 1e-4)) - y - 0.5 * y * y;
    return Math.min(TUNING.maxSweep, 0.01 + 1.04 * b + 0.3 * y ** 4 + turns);
  }
  const near = -Math.log(Math.max(1 - x, 1e-4)) - x - 0.5 * x * x;
  return Math.min(TUNING.maxSweep, TUNING.sweepMargin + Math.PI + 2 / b + 2.95 / (b * b) + near);
}

const TUNING = { maxSweep: 9, sweepMargin: 0.12 };

export interface Path {
  /** Total angle swept before escaping, or null when the hole swallows the ray. */
  sweep: number | null;
  /** 1 / r at each requested angle, NaN past the end of the path. */
  at: number[];
}

/** Fixed-step fourth-order Runge-Kutta, exactly as in the shader. */
export function trace(ray: Ray, steps: number, angles: readonly number[] = []): Path {
  const h = sweepEstimate(impactOf(ray)) / steps;
  const at = angles.map(() => Number.NaN);
  let u = ray.u0;
  let w = ray.w0;
  const f = (x: number) => x * (1.5 * x - 1);
  for (let i = 0; i < steps; i++) {
    const k1 = f(u);
    const k2 = f(u + 0.5 * h * w);
    const k3 = f(u + 0.5 * h * w + 0.25 * h * h * k1);
    const k4 = f(u + h * w + 0.5 * h * h * k2);
    const un = u + h * w + ((h * h) / 6) * (k1 + k2 + k3);
    const wn = w + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    angles.forEach((angle, j) => {
      const t = angle / h - i;
      if (t >= 0 && t < 1) {
        const value = hermite(u, un, w * h, wn * h, t);
        if (value > 0 && value < 1) at[j] = value;
      }
    });
    if (un > 1) return { sweep: null, at };
    if (un < 0) {
      // Linear guess, then one Newton step on the cubic.
      let t = u / (u - un);
      const slope =
        (hermite(u, un, w * h, wn * h, t + 0.01) - hermite(u, un, w * h, wn * h, t)) / 0.01;
      t -= hermite(u, un, w * h, wn * h, t) / slope;
      return { sweep: (i + t) * h, at };
    }
    u = un;
    w = wn;
  }
  return { sweep: steps * h, at };
}

function hermite(a: number, b: number, da: number, db: number, t: number): number {
  const s = 1 - t;
  return s * s * (1 + 2 * t) * a + t * t * (3 - 2 * t) * b + s * s * t * da - t * t * s * db;
}

/**
 * Radius where a ray crosses a plane, without stepping: `psi` is the angle from the direction of the
 * observer to the crossing (Beloborodov 2002). Good to a few percent outside r = 2. Used far away.
 */
export function crossingRadius(b: number, psi: number): number {
  const c = Math.cos(psi);
  const k = (1 - c) / (2 * (1 + c));
  return Math.sqrt(k * k + (b * b) / Math.max(1e-6, 1 - c * c)) - k;
}

/**
 * Impact parameter of the Einstein ring for an observer at `near` and scenery at `far` behind the
 * hole: b (1/near + 1/far) = bending(b), to second order in 1/b. To first order that is the familiar
 * sqrt(2 r_s near far / (near + far)); the hole is close enough here for the next term to add 10%.
 */
export function einsteinRadius(near: number, far: number): number {
  const k = 1 / near + 1 / far;
  let b = Math.sqrt(2 / k);
  for (let i = 0; i < 30; i++) b = Math.sqrt((2 + SECOND_ORDER / b) / k);
  return b;
}
const SECOND_ORDER = (15 * Math.PI) / 16;

/** Orbital speed of the disc gas at radius r, as set by the brief: sqrt(r_s / 2r). */
export const orbitalSpeed = (r: number): number => Math.sqrt(1 / (2 * r));

/**
 * Observed over emitted frequency for gas on a circular orbit at `r`. `along` is the cosine between
 * its velocity and the direction the light leaves in.
 */
export function gasDoppler(r: number, along: number): number {
  const beta = orbitalSpeed(r);
  return (Math.sqrt(1 - beta * beta) * Math.sqrt(1 - 1 / r)) / (1 - beta * along);
}
