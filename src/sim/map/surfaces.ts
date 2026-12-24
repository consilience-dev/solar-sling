import { atan2 } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import type { Opening, Surface } from './types';

/** A place seen from a surface. */
export interface SurfaceSpot {
  /** Over its face, cu. Below 0 behind it. */
  height: number;
  /** Straight out of its face there. */
  normal: Dir;
  /** It is over the surface, or behind it, and not past its edges. */
  isOver: boolean;
}

/**
 * False where a place is surely farther than `reach` from every part of a surface. It costs little, and a map on the
 * ground has a hundred surfaces.
 */
export function isNear(surface: Surface, at: Readonly<Point>, reach: number): boolean {
  const { length, width } = surface;
  const x = at.x - surface.x;
  const y = at.y - surface.y;
  const z = at.z - surface.z;
  // A bent surface ends nearer to its middle than a flat one.
  const most = Math.sqrt(length * length + width * width) / 2 + reach;
  return x * x + y * y + z * z <= most * most;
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
    const isThere = isBeside && Math.abs(far) <= length / 2;
    const isOpen = isThere && !!surface.openings?.some((opening) => isIn(opening, n, at));
    return { height: out, normal: [...n], isOver: isThere && !isOpen };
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

/** A place, seen straight onto a surface that faces along `n`, lies in an opening of it. */
function isIn({ x, y, z, way: w, length, width, bend }: Opening, n: Dir, at: Point): boolean {
  const d: Dir = [at.x - x, at.y - y, at.z - z];
  const far = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
  const beside =
    d[0] * (n[1] * w[2] - n[2] * w[1]) +
    d[1] * (n[2] * w[0] - n[0] * w[2]) +
    d[2] * (n[0] * w[1] - n[1] * w[0]);
  if (bend === undefined) return Math.abs(beside) <= width / 2 && Math.abs(far) <= length / 2;
  const away = Math.sqrt(far * far + beside * beside);
  return Math.abs(away - bend) <= width / 2 && Math.abs(atan2(beside, far) * bend) <= length / 2;
}
