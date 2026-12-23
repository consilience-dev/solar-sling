import type { LegDestination } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';

/** A straight course from the origin to (x, y) on the far plane. */
export interface CourseLine {
  /** Index into the leg's destinations. */
  destination: number;
  kind: 'true' | 'level';
  x: number;
  y: number;
}

/** True and level line of every destination (04-cruise-spec §2). */
export function linesOf(destinations: readonly LegDestination[]): CourseLine[] {
  return destinations.flatMap(({ x, y }, destination): CourseLine[] => [
    { destination, kind: 'true', x, y },
    { destination, kind: 'level', x, y: 0 },
  ]);
}

export function pointOn(line: CourseLine, z: number, length: number): Vec3 {
  const f = z / length;
  return { x: line.x * f, y: line.y * f, z };
}

/** Shortest distance from `p` to the line. */
export function distanceToLine(line: CourseLine, p: Vec3, length: number): number {
  const f =
    (p.x * line.x + p.y * line.y + p.z * length) /
    (line.x * line.x + line.y * line.y + length * length);
  return distance(p, pointOn(line, f * length, length));
}

export function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
