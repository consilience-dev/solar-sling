/** Bodies on rails: every position is a pure function of the spec and the system time. Spec section 3. */
import type { BodyState, OrbitSpec, SystemSpec } from '@/contracts';
import { C_SU } from '@/contracts';
import { cos, sin, TAU, wrapPi } from '@/core/dmath';

const TUNING = {
  /** Fastest body speed handed out, in beta units. */
  maxBodyBeta: 0.9,
  newtonSteps: 6,
};

/** Layout of the per-tick body cache: BODY_STRIDE numbers per body, velocities in beta units. */
export const BODY_STRIDE = 6;
export const X = 0;
export const Y = 1;
export const VX = 2;
export const VY = 3;
export const RADIUS = 4;
/** Pulsation factor. Scales the collision radius and the anchor minRadius. */
export const PULSE = 5;

/** Scratch: position (su) and velocity (beta units) relative to the parent. */
const rel = { x: 0, y: 0, vx: 0, vy: 0 };

function orbitAt(o: OrbitSpec, t: number): void {
  const meanAnomaly = o.meanAnomaly0 + (TAU * t) / o.period;
  const e = o.e;
  if (e === 0) {
    const angle = o.argPeri + o.dir * meanAnomaly;
    const c = cos(angle);
    const s = sin(angle);
    const speed = (o.dir * TAU * o.a) / (o.period * C_SU);
    rel.x = o.a * c;
    rel.y = o.a * s;
    rel.vx = -speed * s;
    rel.vy = speed * c;
    return;
  }
  const m = wrapPi(meanAnomaly);
  let ecc = m + e * sin(m);
  for (let i = 0; i < TUNING.newtonSteps; i++) {
    ecc -= (ecc - e * sin(ecc) - m) / (1 - e * cos(ecc));
  }
  // cos and sin of the true anomaly straight from E: the same angle as the spec's atan2 form, but cheaper.
  const shrink = 1 - e * cos(ecc);
  const root = Math.sqrt(1 - e * e);
  const cosNu = (cos(ecc) - e) / shrink;
  const sinNu = (root * sin(ecc)) / shrink;
  const cosPeri = cos(o.argPeri);
  const sinPeri = sin(o.argPeri);
  const c = cosPeri * cosNu - o.dir * sinPeri * sinNu;
  const s = sinPeri * cosNu + o.dir * cosPeri * sinNu;
  const r = o.a * shrink;
  const k = (TAU * o.a) / (o.period * root * C_SU);
  const radial = k * e * sinNu;
  const transverse = o.dir * k * (1 + e * cosNu);
  rel.x = r * c;
  rel.y = r * s;
  rel.vx = radial * c - transverse * s;
  rel.vy = radial * s + transverse * c;
}

function pulseAt(spec: SystemSpec, body: number, t: number): number {
  const p = spec.bodies[body]!.pulsation;
  return p === null ? 1 : 1 + p.amplitude * sin((TAU * t) / p.period + p.phase0);
}

/** How fast a pulsating surface moves outward, in beta units. Negative while it shrinks. */
export function surfaceBeta(spec: SystemSpec, body: number, t: number): number {
  const { pulsation: p, radius } = spec.bodies[body]!;
  if (p === null) return 0;
  const rate = TAU / p.period;
  return (radius * p.amplitude * rate * cos(rate * t + p.phase0)) / C_SU;
}

/** Scale that brings a velocity under the speed cap. */
function capScale(vx: number, vy: number): number {
  const sq = vx * vx + vy * vy;
  const max = TUNING.maxBodyBeta;
  return sq > max * max ? max / Math.sqrt(sq) : 1;
}

/** Fills the cache for every body at time t. Parents always come before their children. */
export function writeBodies(spec: SystemSpec, t: number, out: Float64Array): void {
  const bodies = spec.bodies;
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i]!;
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    if (body.parent >= 0) {
      const po = body.parent * BODY_STRIDE;
      x = out[po + X]!;
      y = out[po + Y]!;
      vx = out[po + VX]!;
      vy = out[po + VY]!;
    }
    if (body.orbit !== null) {
      orbitAt(body.orbit, t);
      x += rel.x;
      y += rel.y;
      vx += rel.vx;
      vy += rel.vy;
      const cap = capScale(vx, vy);
      vx *= cap;
      vy *= cap;
    }
    const pulse = pulseAt(spec, i, t);
    const o = i * BODY_STRIDE;
    out[o + X] = x;
    out[o + Y] = y;
    out[o + VX] = vx;
    out[o + VY] = vy;
    out[o + RADIUS] = body.radius * pulse;
    out[o + PULSE] = pulse;
  }
}

/** Same numbers as `writeBodies`, bit for bit, for one body. */
export function bodyState(spec: SystemSpec, body: number, t: number, out: BodyState): BodyState {
  const b = spec.bodies[body]!;
  if (b.parent >= 0) {
    bodyState(spec, b.parent, t, out);
  } else {
    out.x = 0;
    out.y = 0;
    out.vx = 0;
    out.vy = 0;
  }
  if (b.orbit !== null) {
    orbitAt(b.orbit, t);
    out.x += rel.x;
    out.y += rel.y;
    const vx = out.vx + rel.vx;
    const vy = out.vy + rel.vy;
    const cap = capScale(vx, vy);
    out.vx = vx * cap;
    out.vy = vy * cap;
  }
  out.radius = b.radius * pulseAt(spec, body, t);
  return out;
}

const pickupBody: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

export function pickupPos(
  spec: SystemSpec,
  pickup: number,
  t: number,
  out: Float64Array,
): Float64Array {
  const p = spec.pickups[pickup]!;
  const angle = p.angle0 + p.angVel * t;
  let x = 0;
  let y = 0;
  if (p.body >= 0) {
    bodyState(spec, p.body, t, pickupBody);
    x = pickupBody.x;
    y = pickupBody.y;
  }
  out[0] = x + p.r * cos(angle);
  out[1] = y + p.r * sin(angle);
  return out;
}
