import { wrapPi } from '@/core/dmath';

const TUNING = {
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
 * The world to point a flying player at: near, unused, and not too far off the course. -1 = none, then the
 * gate is what comes next. `aim` is the course, a bearing, rad from +y.
 */
export function pickNext(
  from: { x: number; y: number },
  aim: number,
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
    const cost = (Math.hypot(dx, dy) + TUNING.turn * off) * (w.id === before ? TUNING.keep : 1);
    if (cost >= least) continue;
    least = cost;
    id = w.id;
  }
  return id;
}

/** How many rings the picture of a hold makes room for. */
const WAYS = 2;

/** Where a release can lead from here: the nearest worlds that still pay, and the gate (-1) when it is nearer. */
export function waysFrom(
  from: { x: number; y: number },
  worlds: readonly Candidate[],
  gate: { x: number; y: number },
): number[] {
  const far = (p: { x: number; y: number }) => Math.hypot(p.x - from.x, p.y - from.y);
  return [...worlds.filter((w) => !w.isSpent), { id: -1, ...gate }]
    .sort((a, b) => far(a) - far(b))
    .slice(0, WAYS)
    .map((w) => w.id);
}
