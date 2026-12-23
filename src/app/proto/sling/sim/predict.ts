/** The path ahead: straight on from here, or from a release right now. */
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

/**
 * Where the ship gets to when it leaves the line now with rapidity `w`: the first ring that has not paid yet,
 * the gate, or null when something solid or the rim comes first.
 */
export function leadsTo(s: ProtoState, w: number, bearing: number): number | 'gate' | null {
  const { spec, system } = s;
  const { seconds, step, depth } = TUNING.green;
  const size = spec.bodies.length * BODY_STRIDE;
  if (scratch.length < size) scratch = new Float64Array(size);
  const reach = C_SU * tanh(w) * step;
  const dx = sin(bearing) * reach;
  const dy = cos(bearing) * reach;
  for (let k = 1; k * step <= seconds; k++) {
    const x = s.x + dx * k;
    const y = s.y + dy * k;
    const t = s.t + k * step;
    if (hypot(x, y) >= spec.radius) {
      return Math.abs(wrapPi(atan2(x, y) - system.gate.bearing)) <= system.gate.half
        ? 'gate'
        : null;
    }
    writeBodies(spec, t, scratch);
    for (let i = 0; i < spec.bodies.length; i++) {
      const { collide, heat, anchor } = spec.bodies[i]!;
      const o = i * BODY_STRIDE;
      const d = hypot(x - scratch[o + X]!, y - scratch[o + Y]!);
      const pays = i !== s.tBody && s.used[i] === 0 && (system.bodies[i]?.value ?? 0) > 0;
      if (pays && anchor !== null && d < anchor.ringRadius * depth) return i;
      const solid = Math.max(scratch[o + RADIUS]!, heat?.radius ?? 0) + SHIP_RADIUS_SU;
      if (collide !== 'none' && d < solid) return null;
    }
    for (const h of spec.hazards) {
      if (h.kind !== 'belt') continue;
      const o = h.body * BODY_STRIDE;
      const ox = x - scratch[o + X]!;
      const oy = y - scratch[o + Y]!;
      const d = hypot(ox, oy);
      for (const rock of h.rocks) {
        if (Math.abs(d - rock.r) > rock.radius + SHIP_RADIUS_SU) continue;
        const at = rockAt(h, rock, t);
        if (hypot(ox - at.x, oy - at.y) < rock.radius + SHIP_RADIUS_SU) return null;
      }
    }
  }
  return null;
}
