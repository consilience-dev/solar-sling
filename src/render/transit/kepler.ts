import type { BodySpec, BodyState, SystemSpec } from '@/contracts';
import { C_SU } from '@/contracts';
import { atan2, clamp, cos, sin } from '@/core/dmath';

/**
 * Stand-in for `sim.transit.bodyState` and `pickupPos` (03-transit-spec section 3) until T1 is on main.
 * Same formulas, so swapping the import changes nothing on screen.
 */
const TUNING = { newtonSteps: 6, maxBodyBeta: 0.9 };

export function eccentricAnomaly(body: BodySpec, t: number): number {
  const o = body.orbit;
  if (!o) return 0;
  const m = o.meanAnomaly0 + (2 * Math.PI * t) / o.period;
  let e = m + o.e * sin(m);
  for (let i = 0; i < TUNING.newtonSteps; i++) e -= (e - o.e * sin(e) - m) / (1 - o.e * cos(e));
  return e;
}

export function bodyState(spec: SystemSpec, id: number, t: number, out: BodyState): BodyState {
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  for (let i = id; i >= 0; i = spec.bodies[i]!.parent) {
    const body = spec.bodies[i]!;
    const o = body.orbit;
    if (!o) continue;
    const half = eccentricAnomaly(body, t) / 2;
    const nu = 2 * atan2(Math.sqrt(1 + o.e) * sin(half), Math.sqrt(1 - o.e) * cos(half));
    const r = (o.a * (1 - o.e * o.e)) / (1 + o.e * cos(nu));
    const theta = o.argPeri + o.dir * nu;
    const k = (2 * Math.PI * o.a) / (o.period * Math.sqrt(1 - o.e * o.e));
    const radial = k * o.e * sin(nu);
    const across = o.dir * k * (1 + o.e * cos(nu));
    const c = cos(theta);
    const s = sin(theta);
    x += r * c;
    y += r * s;
    vx += radial * c - across * s;
    vy += radial * s + across * c;
  }
  const speed = Math.sqrt(vx * vx + vy * vy) / C_SU;
  const scale = speed > TUNING.maxBodyBeta ? TUNING.maxBodyBeta / speed : 1;
  const { radius, pulsation } = spec.bodies[id]!;
  out.x = x;
  out.y = y;
  out.vx = (vx / C_SU) * scale;
  out.vy = (vy / C_SU) * scale;
  out.radius = pulsation
    ? radius *
      (1 +
        pulsation.amplitude *
          sin(clamp(t, 0, 1e9) * ((2 * Math.PI) / pulsation.period) + pulsation.phase0))
    : radius;
  return out;
}

const parent: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

export function pickupPos(
  spec: SystemSpec,
  id: number,
  t: number,
  out: Float64Array,
): Float64Array {
  const p = spec.pickups[id]!;
  const a = p.angle0 + p.angVel * t;
  if (p.body >= 0) bodyState(spec, p.body, t, parent);
  out[0] = (p.body >= 0 ? parent.x : 0) + p.r * cos(a);
  out[1] = (p.body >= 0 ? parent.y : 0) + p.r * sin(a);
  return out;
}
