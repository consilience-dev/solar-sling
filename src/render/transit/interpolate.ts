import type { TransitState } from '@/contracts';
import { ShipMode } from '@/contracts';
import { lerp, wrapPi } from '@/core/dmath';

export interface Point {
  x: number;
  y: number;
}
export type BodyAt = (body: number, t: number, out: Point) => Point;

/** Shortest way round, so a tether crossing +-PI never spins the long way. */
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapPi(b - a) * t;

const centre: Point = { x: 0, y: 0 };

/**
 * Ship position between two sim states. On a tether it follows the circle around the moving body,
 * because a straight blend would cut the corner and make the swing wobble.
 */
export function shipPosition(
  prev: TransitState,
  curr: TransitState,
  alpha: number,
  bodyAt: BodyAt,
  out: Point,
): Point {
  const swinging =
    prev.mode === ShipMode.Tethered && curr.mode === ShipMode.Tethered && prev.tBody === curr.tBody;
  if (swinging) {
    bodyAt(curr.tBody, lerp(prev.t, curr.t, alpha), centre);
    const r = lerp(prev.tRadius, curr.tRadius, alpha);
    const a = lerpAngle(prev.tAngle, curr.tAngle, alpha);
    out.x = centre.x + r * Math.cos(a);
    out.y = centre.y + r * Math.sin(a);
  } else {
    out.x = lerp(prev.x, curr.x, alpha);
    out.y = lerp(prev.y, curr.y, alpha);
  }
  return out;
}
