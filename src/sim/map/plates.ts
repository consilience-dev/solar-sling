import { atan2, clamp, cos, PI, sin } from '@/core/dmath';
import type { Dir, Point } from '../flight/index';
import type { Plate } from './types';

/** Plates and their field, as functions of their data, a place and a velocity. Nothing here knows of a flight. */

const TUNING = {
  /** The pull toward a plate is strongest halfway out, where this many times `x * (1 - x)` is one. */
  hump: 4,
  /** It draws no ship in faster than this, cu/s, or it would throw it at the hull itself. */
  drawIn: 20,
};

/** A place seen from a plate. */
export interface PlateSpot {
  /** Over the live face, cu. Below 0 behind it. */
  height: number;
  /** Straight out of the live face there. */
  normal: Dir;
  /** It is over the plate, or behind it, and not past its edges. */
  isOver: boolean;
}

export function spotOn(plate: Plate, at: Readonly<Point>): PlateSpot {
  const { normal: n, along: a, length, width, bend } = plate;
  const d: Dir = [at.x - plate.x, at.y - plate.y, at.z - plate.z];
  const out = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  const far = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
  const x = n[1] * a[2] - n[2] * a[1];
  const y = n[2] * a[0] - n[0] * a[2];
  const z = n[0] * a[1] - n[1] * a[0];
  const isBeside = Math.abs(d[0] * x + d[1] * y + d[2] * z) <= width / 2;
  if (!bend) {
    return { height: out, normal: [...n], isOver: isBeside && Math.abs(far) <= length / 2 };
  }
  // From the middle of the curve. In a hollow that lies on the live side, and everything is seen from inside.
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

/** What the field of a plate goes by, in degrees and per second. */
export interface FieldTuning {
  glideCone: number;
  glidePath: number;
  glidePathEnd: number;
  glideDamp: number;
}

/**
 * What the field does to a ship at a spot, cu/s², or null where it does not reach. It reaches only a ship that has
 * its underside to the plate. `isLine`: the ship flies along the plate, and is pushed on for it.
 */
export function fieldAt(
  { field }: Plate,
  { height, normal: n, isOver }: PlateSpot,
  up: Readonly<Dir>,
  v: Readonly<Dir>,
  { glideCone, glidePath, glidePathEnd, glideDamp }: FieldTuning,
): { force: Dir; isLine: boolean } | null {
  if (!isOver || height < 0 || height >= field.reach) return null;
  if (up[0] * n[0] + up[1] * n[1] + up[2] * n[2] < cosine(glideCone)) return null;
  const leaving = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  const low = height / field.height;
  const far = (height - field.height) / (field.reach - field.height);
  // Coming in, it is a spring and no more, so how hard it pushes says how fast is too fast.
  const spring =
    height < field.height
      ? field.push * (1 - low * low)
      : -field.hold * TUNING.hump * far * (1 - far) * clamp(1 + leaving / TUNING.drawIn, 0, 1);
  const lift = Math.max(-field.hold, spring - glideDamp * Math.max(0, leaving));
  const force: Dir = [n[0] * lift, n[1] * lift, n[2] * lift];
  const way: Dir = [v[0] - n[0] * leaving, v[1] - n[1] * leaving, v[2] - n[2] * leaving];
  const pace = Math.sqrt(way[0] * way[0] + way[1] * way[1] + way[2] * way[2]);
  if (pace === 0) return { force, isLine: false };
  const speed = Math.sqrt(pace * pace + leaving * leaving);
  const steep = Math.abs(leaving) / speed;
  const [best, worst] = [sine(glidePath), sine(glidePathEnd)];
  const share = clamp((worst - steep) / (worst - best), 0, 1);
  for (let i = 0; i < 3; i++) force[i] = force[i]! + (way[i]! / pace) * field.along * share;
  return { force, isLine: share > 0 };
}

const cosine = (degrees: number): number => cos((degrees * PI) / 180);
const sine = (degrees: number): number => sin((degrees * PI) / 180);
