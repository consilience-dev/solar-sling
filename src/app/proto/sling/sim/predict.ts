/** The path ahead: straight on from here, or from a release right now. */
import { C_SU, DT, SHIP_RADIUS_SU } from '@/contracts';
import { cos, sin, tanh } from '@/core/dmath';
import { BODY_STRIDE, RADIUS, writeBodies, X, Y } from '@/sim/transit/bodies';
import type { ProtoState } from '../types';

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
