import { clamp } from '@/core/dmath';
import type { Gap } from './leg';

/** How far along the lane the point nearest to (x, y, z) lies, 0 at its start and 1 at its end. */
export function alongLane(gap: Gap, x: number, y: number, z: number): number {
  const dx = gap.bx - gap.ax;
  const dy = gap.by - gap.ay;
  const dz = gap.bz - gap.az;
  const along = (x - gap.ax) * dx + (y - gap.ay) * dy + (z - gap.az) * dz;
  return clamp(along / (dx * dx + dy * dy + dz * dz), 0, 1);
}

/** Distance from a point to the centre line of the lane. */
export function distanceToLane(gap: Gap, x: number, y: number, z: number): number {
  const f = alongLane(gap, x, y, z);
  const dx = x - gap.ax - f * (gap.bx - gap.ax);
  const dy = y - gap.ay - f * (gap.by - gap.ay);
  const dz = z - gap.az - f * (gap.bz - gap.az);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
