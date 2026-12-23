import { wrapPi } from '@/core/dmath';

const TUNING = {
  /** On the line only worlds within this angle of the window's middle count, in flight within this one of the course. */
  aimed: 1.2,
  ahead: 1.25,
  /** How much a detour of one radian costs, in su. */
  turn: 110,
  /** Another world must be this much better before the choice moves, so the highlight does not flicker. */
  keep: 0.75,
};

export interface Candidate {
  id: number;
  x: number;
  y: number;
  /** Already paid, or cannot be held. */
  isSpent: boolean;
}

/**
 * The world to point the player at: near, unused, and where the ship goes or can be thrown. -1 = none, then the
 * gate is what comes next. `aim` is a bearing, rad from +y.
 */
export function pickNext(
  from: { x: number; y: number },
  aim: number,
  isHeld: boolean,
  worlds: readonly Candidate[],
  before: number,
): number {
  let id = -1;
  let least = Number.POSITIVE_INFINITY;
  for (const w of worlds) {
    if (w.isSpent) continue;
    const dx = w.x - from.x;
    const dy = w.y - from.y;
    const off = Math.abs(wrapPi(Math.atan2(dx, dy) - aim));
    if (off > (isHeld ? TUNING.aimed : TUNING.ahead)) continue;
    const cost = (Math.hypot(dx, dy) + TUNING.turn * off) * (w.id === before ? TUNING.keep : 1);
    if (cost >= least) continue;
    least = cost;
    id = w.id;
  }
  return id;
}
