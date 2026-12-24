import type { CrossingMoment } from '@/render/crossing';
import type { crossing } from '@/sim';

/** After the arrival the ship drifts on toward the star, slower and slower, for so many seconds of its way. */
const DRIFT = 8;

export const newMoment = (): CrossingMoment => ({
  ...{ seconds: 0, total: 0, burn: 0, coast: 0, level: 0, leftLy: 0 },
});

/** What the picture is told: `seconds` since the drive lit, below 0 before that, and any time after the arrival. */
export function fillMoment(
  out: CrossingMoment,
  c: crossing.Crossing,
  state: Readonly<crossing.CrossingState>,
  seconds: number,
): CrossingMoment {
  const past = Math.max(0, seconds - c.aboard);
  out.seconds = Math.min(seconds, c.aboard) + DRIFT * (1 - Math.exp(-past / DRIFT));
  out.total = c.aboard;
  out.burn = c.burn;
  out.coast = c.coast;
  out.level = state.level;
  out.leftLy = state.lightYearsLeft;
  return out;
}
