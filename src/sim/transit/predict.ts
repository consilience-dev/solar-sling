/** Free-flight prediction. Spec section 13. */
import type { TransitState } from '@/contracts';
import { C_SU, DT, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import { hypot } from '@/core/dmath';
import { mod } from '../mods';
import { BODY_STRIDE, RADIUS, writeBodies, X, Y } from './bodies';
import { fieldSum, sailFactor, sumFields } from './motion';
import type { SimState } from './state';

/** Scratch body cache. Grows to the largest system seen, then never allocates again. */
let scratch = new Float64Array(0);

/**
 * Follows the same arithmetic as `step`, so that until a hazard, pickup or input interferes the ship
 * passes through exactly these points. Point k is the position after (k + 1) * strideTicks ticks.
 */
export function predict(
  state: TransitState,
  seconds: number,
  strideTicks: number,
  out: Float32Array,
): number {
  const s = state as SimState;
  if (s.outcome !== null) return 0;
  const spec = s.spec;
  if (scratch.length < s._bodies.length) scratch = new Float64Array(s._bodies.length);
  const ticks = Math.round(seconds / DT);
  const maxPoints = Math.floor(out.length / 2);
  const rimSq = spec.radius * spec.radius;
  let x = s.x;
  let y = s.y;
  let px = s.px;
  let py = s.py;
  let t = s.t;
  let points = 0;
  const sail = mod(s.stats, 'sail');
  // The tick that lets go of a tether does not move the ship.
  const start = s.mode === ShipMode.Tethered ? 2 : 1;
  for (let i = 1; i <= ticks && points < maxPoints; i++) {
    t += DT;
    if (i >= start) {
      writeBodies(spec, t, scratch);
      sumFields(spec, scratch, x, y, t, sail);
      const sailed = sailFactor(px, py);
      px = (px * sailed + fieldSum.ax * DT) * fieldSum.keep;
      py = (py * sailed + fieldSum.ay * DT) * fieldSum.keep;
      const m = hypot(px, py);
      if (m > s._pMax || (m < s._pMin && m > 0)) {
        const k = (m > s._pMax ? s._pMax : s._pMin) / m;
        px *= k;
        py *= k;
      }
      const move = (C_SU * DT) / Math.sqrt(1 + px * px + py * py);
      x += px * move;
      y += py * move;
      if (x * x + y * y >= rimSq || touchesBody(s, x, y)) return points;
    }
    if (i % strideTicks === 0) {
      out[points * 2] = x;
      out[points * 2 + 1] = y;
      points++;
    }
  }
  return points;
}

function touchesBody(s: SimState, x: number, y: number): boolean {
  const specs = s.spec.bodies;
  for (let i = 0; i < specs.length; i++) {
    if (specs[i]!.collide === 'none') continue;
    const o = i * BODY_STRIDE;
    const dx = x - scratch[o + X]!;
    const dy = y - scratch[o + Y]!;
    const reach = scratch[o + RADIUS]! + SHIP_RADIUS_SU;
    if (dx * dx + dy * dy <= reach * reach) return true;
  }
  return false;
}
