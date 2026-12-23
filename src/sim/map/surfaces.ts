import { atan2 } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import type { Surface } from './types';

/** A place seen from a surface. */
export interface SurfaceSpot {
  /** Over its face, cu. Below 0 behind it. */
  height: number;
  /** Straight out of its face there. */
  normal: Dir;
  /** It is over the surface, or behind it, and not past its edges. */
  isOver: boolean;
}

export function spotOn(surface: Surface, at: Readonly<Point>): SurfaceSpot {
  const { normal: n, along: a, length, width, bend } = surface;
  const d: Dir = [at.x - surface.x, at.y - surface.y, at.z - surface.z];
  const out = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  const far = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
  const x = n[1] * a[2] - n[2] * a[1];
  const y = n[2] * a[0] - n[0] * a[2];
  const z = n[0] * a[1] - n[1] * a[0];
  const isBeside = Math.abs(d[0] * x + d[1] * y + d[2] * z) <= width / 2;
  if (!bend) {
    return { height: out, normal: [...n], isOver: isBeside && Math.abs(far) <= length / 2 };
  }
  // From the middle of the curve. In a hollow that lies on the open side, and everything is seen from inside.
  const side = bend > 0 ? 1 : -1;
  const up = (out + bend) * side;
  const distance = Math.sqrt(up * up + far * far);
  const c = distance > 0 ? up / distance : 1;
  const s = distance > 0 ? far / distance : 0;
  return {
    height: (distance - Math.abs(bend)) * side,
    normal: [n[0] * c + a[0] * s * side, n[1] * c + a[1] * s * side, n[2] * c + a[2] * s * side],
    isOver: isBeside && Math.abs(atan2(far, up) * bend) <= length / 2,
  };
}
