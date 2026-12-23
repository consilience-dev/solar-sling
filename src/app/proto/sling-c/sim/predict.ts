/** The path ahead: straight on from here, or from a release right now. */
import type { SystemSpec } from '@/contracts';
import { C_SU, DT, SHIP_RADIUS_SU } from '@/contracts';
import { atan2, cos, hypot, sin, tanh, wrapPi } from '@/core/dmath';
import { BODY_STRIDE, RADIUS, writeBodies, X, Y } from '@/sim/transit/bodies';
import { TUNING } from '../tuning';
import type { ProtoState } from '../types';
import { rockAt } from './rocks';

let scratch = new Float64Array(0);

/**
 * Writes (x, y) pairs into `out`, one for every `stride` ticks of world time, and returns their number.
 * Stops at the rim and where the ship would hit a body or a hot zone.
 */
export function predict(s: ProtoState, seconds: number, stride: number, out: Float32Array): number {
  const { spec } = s;
  const size = spec.bodies.length * BODY_STRIDE;
  if (scratch.length < size) scratch = new Float64Array(size);
  const reach = C_SU * tanh(s.tBody >= 0 && s.mode === 1 ? s.hold.pays : s.w) * DT * stride;
  const dx = sin(s.bearing) * reach;
  const dy = cos(s.bearing) * reach;
  const points = Math.min(Math.floor(out.length / 2), Math.floor(seconds / (DT * stride)));
  for (let k = 1; k <= points; k++) {
    const x = s.x + dx * k;
    const y = s.y + dy * k;
    if (x * x + y * y >= spec.radius * spec.radius) return k - 1;
    writeBodies(spec, s.t + k * stride * DT, scratch);
    for (let i = 0; i < spec.bodies.length; i++) {
      const { collide, heat } = spec.bodies[i]!;
      if (collide === 'none') continue;
      const o = i * BODY_STRIDE;
      const r = Math.max(scratch[o + RADIUS]!, heat?.radius ?? 0) + SHIP_RADIUS_SU;
      const ox = x - scratch[o + X]!;
      const oy = y - scratch[o + Y]!;
      if (ox * ox + oy * oy < r * r) return k - 1;
    }
    out[k * 2 - 2] = x;
    out[k * 2 - 1] = y;
  }
  return points;
}

/** Bodies at the next moments, `green.step` apart. Shared by all the directions tried in one tick. */
const ahead = { spec: null as SystemSpec | null, t: 0, steps: 0, bodies: new Float64Array(0) };

/** Offset in `ahead.bodies` of the bodies k steps from now. */
function bodiesAt(s: ProtoState, k: number): number {
  const { step } = TUNING.green;
  const size = s.spec.bodies.length * BODY_STRIDE;
  if (ahead.spec !== s.spec || ahead.t !== s.t) {
    const seconds = Math.max(TUNING.green.seconds, TUNING.wall.seconds);
    const room = (Math.ceil(seconds / step) + 1) * size;
    if (ahead.bodies.length < room) ahead.bodies = new Float64Array(room);
    if (scratch.length < size) scratch = new Float64Array(size);
    Object.assign(ahead, { spec: s.spec, t: s.t, steps: 0 });
  }
  while (ahead.steps < k) {
    ahead.steps++;
    writeBodies(s.spec, s.t + ahead.steps * step, scratch);
    ahead.bodies.set(scratch.subarray(0, size), ahead.steps * size);
  }
  return k * size;
}

/**
 * Where the ship gets to when it flies from here with rapidity `w`: the first ring that has not paid yet,
 * the gate, or null when something solid or the rim comes first. `any`: a ring that has paid will do too.
 */
export function leadsTo(
  s: ProtoState,
  w: number,
  bearing: number,
  seconds: number = TUNING.green.seconds,
  any = false,
): number | 'gate' | null {
  const { spec, system } = s;
  const { step, depth, clear } = TUNING.green;
  const skin = SHIP_RADIUS_SU + clear;
  const reach = C_SU * tanh(w) * step;
  const dx = sin(bearing) * reach;
  const dy = cos(bearing) * reach;
  for (let k = 1; k * step <= seconds; k++) {
    const x = s.x + dx * k;
    const y = s.y + dy * k;
    const t = s.t + k * step;
    if (hypot(x, y) >= spec.radius) {
      // Back along the last step to where it crossed the rim.
      const over =
        (hypot(x, y) - spec.radius) / Math.max(hypot(x, y) - hypot(x - dx, y - dy), 1e-9);
      const place = atan2(x - dx * over, y - dy * over);
      const room = system.gate.half - clear / spec.radius;
      return Math.abs(wrapPi(place - system.gate.bearing)) <= room ? 'gate' : null;
    }
    const base = bodiesAt(s, k);
    const b = ahead.bodies;
    for (let i = 0; i < spec.bodies.length; i++) {
      const { collide, heat, anchor } = spec.bodies[i]!;
      const o = base + i * BODY_STRIDE;
      const d = hypot(x - b[o + X]!, y - b[o + Y]!);
      const extra = system.bodies[i];
      const pays = s.used[i] === 0 && (extra?.value ?? 0) > 0;
      if (
        i !== s.tBody &&
        extra &&
        (pays || any) &&
        anchor !== null &&
        d < anchor.ringRadius * depth
      )
        return i;
      const solid = Math.max(b[o + RADIUS]!, heat?.radius ?? 0) + skin;
      if (collide !== 'none' && d < solid) return null;
    }
    for (const h of spec.hazards) {
      if (h.kind !== 'belt') continue;
      const o = base + h.body * BODY_STRIDE;
      const ox = x - b[o + X]!;
      const oy = y - b[o + Y]!;
      const d = hypot(ox, oy);
      for (const rock of h.rocks) {
        if (Math.abs(d - rock.r) > rock.radius + skin) continue;
        const at = rockAt(h, rock, t);
        if (hypot(ox - at.x, oy - at.y) < rock.radius + skin) return null;
      }
    }
  }
  return null;
}
