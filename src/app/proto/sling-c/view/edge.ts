import { SHIP_RADIUS_SU } from '@/contracts';
import type { StageFrame } from '@/render/transit/stage';
import type { Picture } from './picture';

const TUNING = {
  /** Pixels at 1080 lines from the sides and the bottom, and from the top, where the readout is. */
  side: 60,
  bottom: 70,
  top: 250,
  /** A thing counts as seen from this far inside the picture, in shares of its half size. */
  seen: 0.95,
  /** Two marks closer than this, in pixels at 1080 lines, are one. Their words need the room. */
  apart: 110,
};

export const GATE = -1;

export interface EdgeMark {
  /** The world, or `GATE`. */
  id: number;
  x: number;
  y: number;
  angle: number;
}

/** The marks to draw. The gate comes first, and two the same way need one, or neither can be read. */
export function edgeMarks(
  f: Pick<StageFrame, 'view' | 'px' | 'bodies'>,
  p: Pick<Picture, 'marked' | 'gateMark'>,
): EdgeMark[] {
  const marks: EdgeMark[] = [];
  for (const id of [GATE, ...p.marked]) {
    const goal = id === GATE ? p.gateMark : f.bodies[id];
    const at = goal && edgePlace(f, goal.x, goal.y);
    if (!at) continue;
    if (marks.some((m) => Math.hypot(m.x - at.x, m.y - at.y) < f.px(TUNING.apart))) continue;
    marks.push({ id, ...at });
  }
  return marks;
}

/** Where to mark, at the edge of the picture, a thing that is out of it. Null while it can be seen. */
export function edgePlace(
  f: Pick<StageFrame, 'view' | 'px'>,
  x: number,
  y: number,
): { x: number; y: number; angle: number } | null {
  const { view } = f;
  const dx = x - view.x;
  const dy = y - view.y;
  const isSeen =
    Math.abs(dx) < view.halfWidth * TUNING.seen && Math.abs(dy) < view.halfHeight * TUNING.seen;
  if (isSeen) return null;
  const roomX = Math.max(SHIP_RADIUS_SU, view.halfWidth - f.px(TUNING.side));
  const room = view.halfHeight - f.px(dy > 0 ? TUNING.top : TUNING.bottom);
  const k = 1 / Math.max(Math.abs(dx) / roomX, Math.abs(dy) / Math.max(SHIP_RADIUS_SU, room));
  return { x: view.x + dx * k, y: view.y + dy * k, angle: Math.atan2(dy, dx) };
}
