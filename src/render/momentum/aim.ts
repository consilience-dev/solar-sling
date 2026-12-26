import { type Color, type PerspectiveCamera, Vector3 } from 'three';
import type { map } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type Marks } from '../cruise/marks';
import { NOSE } from './hud';

/**
 * Where the ship crosses the plane of a ring with hands off. `ring` is its index in the gates of the course, or
 * `DESTINATION`.
 */
export type Aim = map.RingAim & {
  ring: number;
  /** Something solid is in the way there: the mark is a broken one with a warning in it. */
  isBlocked?: boolean;
};

const TUNING = {
  /**
   * The mark lies on the plane: a circle round the marker of the drift, as large as this in cu, but never smaller or
   * larger than so many px. In a ring that is still small in the picture it is no larger than this share of it.
   */
  mark: { cu: 9, least: 27, most: 40, share: 0.4, widthPx: 4, dotPx: 6, gain: 2.6 },
  /** Farther out than this many radii it stays there, with an arrow beyond it, so many px on. */
  far: { radii: 2, arrowPx: 24, beyond: 30 },
  /** The line from the mark to the rim is dots, so many px apart, and at most so many. */
  line: { every: 11, most: 24, px: 2.6, alpha: 0.85 },
  /** The side of the rim where the ship passes: the share of the turn that is lit, and how far outside the rim. */
  side: { share: 0.2, over: 1.1, widthPx: 7, gain: 2 },
  dim: 0.5,
  blocked: { dashes: 5, fill: 0.55, widthPx: 6, warnPx: 15 },
};
/** How bright the aim is on a gate that is still shut. */
export const AIM_DIM = TUNING.dim;

const UP = new Vector3(0, 1, 0);
const point = new Vector3();
const out = new Vector3();
const right = new Vector3();
const rise = new Vector3();
const seen = new Vector3();

/** Draws it and says in which colour. `middle` and `normal` are the ring's, in the axes of the world. */
export function drawAim(
  marks: Marks,
  aim: Aim,
  radius: number,
  { middle, normal }: { middle: Vector3; normal: Vector3 },
  camera: PerspectiveCamera,
  { isLate, isDim }: { isLate: boolean; isDim: boolean },
): Color {
  const { mark, far, line, side } = TUNING;
  const { isBlocked } = aim;
  const color = isBlocked
    ? GAME_COLORS.loss
    : aim.isThrough
      ? GAME_COLORS.gain
      : isLate
        ? GAME_COLORS.loss
        : NOSE;
  const bright = isDim ? TUNING.dim : 1;
  out.set(aim.x, aim.y, -aim.z).sub(middle);
  const aside = out.length();
  if (aside > 0) out.divideScalar(aside);
  const held = Math.min(aside, far.radii * radius);
  point.copy(middle).addScaledVector(out, held);

  const perCu = pxAt(point, camera);
  if (perCu <= 0) return color;
  const sized = Math.min(mark.most, Math.max(mark.least, mark.cu * perCu));
  const wide = Math.min(sized / perCu, mark.share * radius);
  const { x, y, z } = point;
  if (isBlocked) {
    const { warnPx, ...broken } = TUNING.blocked;
    marks.hoop(x, y, z, wide, color, mark.gain, 1, { ...broken, normal });
    marks.glyph(Glyph.Warning, x, y, z, 0, warnPx, warnPx, color, mark.gain, 1);
    return color;
  }
  const style = { widthPx: mark.widthPx, normal };
  marks.hoop(x, y, z, wide, color, mark.gain, bright, style);
  marks.glyph(Glyph.Dot, x, y, z, 0, mark.dotPx, mark.dotPx, color, mark.gain, bright);
  if (aim.isThrough) return color;

  // From the mark to the nearest point of the rim, whichever side of it the ship passes.
  const long = Math.abs(held - radius) - wide;
  const dots = Math.min(line.most, Math.floor((long * perCu) / line.every));
  const way = held > radius ? -1 : 1;
  for (let i = 1; i <= dots; i++) {
    const p = seen.copy(point).addScaledVector(out, way * (wide + (long * i) / (dots + 1)));
    const { px, alpha } = line;
    marks.glyph(Glyph.Dot, p.x, p.y, p.z, 0, px, px, color, mark.gain, alpha * bright);
  }

  // A dash of a circle is drawn round the middle of its share, half a turn on from where the circle begins.
  if (Math.abs(normal.y) < 0.99) right.crossVectors(UP, normal).normalize();
  else right.set(1, 0, 0);
  rise.crossVectors(normal, right).normalize();
  right.crossVectors(rise, normal);
  const turn = Math.atan2(out.dot(rise), out.dot(right)) + Math.PI;
  marks.hoop(middle.x, middle.y, middle.z, radius * side.over, color, side.gain, bright, {
    ...{ widthPx: side.widthPx, normal, turn },
    ...{ dashes: 1, fill: side.share },
  });

  if (aside > held) {
    const p = seen.copy(point).addScaledVector(out, wide + far.beyond / perCu);
    rise.copy(out).transformDirection(camera.matrixWorldInverse);
    const { arrowPx } = far;
    const lean = Math.atan2(-rise.x, rise.y);
    marks.glyph(
      Glyph.Arrow,
      ...([p.x, p.y, p.z] as const),
      ...([0, arrowPx, arrowPx] as const),
      ...([color, mark.gain, bright, 0, lean] as const),
    );
  }
  return color;
}

/** Reference pixels per cu at a point, or 0 behind the camera. */
function pxAt(p: Vector3, camera: PerspectiveCamera): number {
  const depth = -seen.copy(p).applyMatrix4(camera.matrixWorldInverse).z;
  return depth > camera.near ? 540 / (Math.tan((camera.fov * Math.PI) / 360) * depth) : 0;
}
