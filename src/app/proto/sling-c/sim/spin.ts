/** Chooses how fast a hold spins, so that the ship is in the window while the promise is full. */
import { DT } from '@/contracts';
import { atan2, cos, lerp, sin, smoothstep, TAU, wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { TUNING } from '../tuning';
import type { ProtoState, SpinPlan } from '../types';

/** Steps tried in each range, turns looked ahead, and what it costs to move away from the middle of a range. */
const SEARCH = { steps: 6, turns: 4, unease: 0.02 };

const moving = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** Direction the window is centred on, now or `later` world seconds from now. */
export function aimOf(s: ProtoState, later = 0): number {
  const aim = s.system.bodies[s.tBody]?.aim;
  if (aim !== undefined) return aim;
  const { vx, vy } = bodyState(s.spec, s.tBody, s.t + later, moving);
  return atan2(vx, vy);
}

/**
 * `turns` is the spin now, at hold second `from`. `scale` says how much that may be changed at once.
 * Every plan stays inside the ranges in TUNING.hold. When none meets the window, the nearest one is taken.
 */
export function planSpin(
  s: ProtoState,
  turns: number,
  from: number,
  scale: readonly number[],
): SpinPlan {
  const h = TUNING.hold;
  const open = TUNING.window.half / TAU;
  const best: SpinPlan = { from, turns, red: h.turns[1]!, climb: h.climb[1]! };
  let least = Number.POSITIVE_INFINITY;
  const aim = aimOf(s, ((h.max + h.red) / 2 - from) * TUNING.clock.hold);
  const angle = atan2(-s.tDir * sin(aim), s.tDir * cos(aim));
  // Turns from here to the middle of the window, and again after every full one.
  const way = (s.tDir * wrapPi(angle - s.tAngle)) / TAU;
  for (let i = 0; i <= SEARCH.steps; i++) {
    for (let j = 0; j <= SEARCH.steps; j++) {
      for (let k = 0; k <= SEARCH.steps; k++) {
        const start = turns * lerp(scale[0]!, scale[1]!, i / SEARCH.steps);
        const climb = lerp(h.climb[0]!, h.climb[1]!, j / SEARCH.steps);
        const red = lerp(h.turns[0]!, h.turns[1]!, k / SEARCH.steps);
        // The whole window should pass between MAX and the snap.
        const early = h.max - from + open / red;
        const late = h.red - from - open / red;
        const unease = SEARCH.unease * (Math.abs(i / SEARCH.steps - 0.5) + 1 - j / SEARCH.steps);
        for (let n = 0; n <= SEARCH.turns; n++) {
          const then = (way + n - (start * climb) / 2) / red + climb / 2;
          if (then < climb) continue;
          const cost = Math.max(0, early - then, then - late) + unease;
          if (cost >= least) continue;
          least = cost;
          Object.assign(best, { turns: start, red, climb });
        }
      }
    }
  }
  return best;
}

/** Turns per second at hold second `time`. */
export const spinAt = (plan: SpinPlan, time: number): number =>
  lerp(plan.turns, plan.red, smoothstep(0, plan.climb, time - plan.from));

/** Hold second at which the ship leaves the window for the first time after `lastFrom`. */
export function lastPass(s: ProtoState): number {
  const { lastFrom } = TUNING.hold;
  const { spin, time } = s.hold;
  let angle = s.tAngle;
  let was = false;
  // One turn past `lastFrom` is always enough.
  const end = Math.max(time, lastFrom) + 1 / Math.min(spin.red, spin.turns) + 1;
  for (let k = 1; time + k * DT < end; k++) {
    const now = time + k * DT;
    angle += s.tDir * spinAt(spin, now) * TAU * DT;
    if (now < lastFrom) continue;
    const heading = atan2(-s.tDir * sin(angle), s.tDir * cos(angle));
    const isIn =
      Math.abs(wrapPi(heading - aimOf(s, k * DT * TUNING.clock.hold))) <= TUNING.window.half;
    if (was && !isIn) return now;
    was = isIn;
  }
  return end;
}
