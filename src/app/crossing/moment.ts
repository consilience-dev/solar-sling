import type { CrossingMoment } from '@/render/crossing';
import type { crossing } from '@/sim';

/** After the arrival the ship drifts on toward the star, slower and slower, for so many seconds of its way. */
const DRIFT = 8;

export const newMoment = (): CrossingMoment => ({
  ...{ seconds: 0, total: 0, burn: 0, coast: 0, level: 0, leftLy: 0 },
});

/**
 * What the picture is told: `seconds` on the screen since the drive lit, below 0 before that, and any time after the
 * arrival. The picture goes by the player's time and by the true level, so a coast that is shown short needs no more.
 */
export function fillMoment(
  out: CrossingMoment,
  { burn, coast, total }: crossing.Showing,
  state: Readonly<crossing.CrossingState>,
  seconds: number,
): CrossingMoment {
  const past = Math.max(0, seconds - total);
  out.seconds = Math.min(seconds, total) + DRIFT * (1 - Math.exp(-past / DRIFT));
  out.total = total;
  out.burn = burn;
  out.coast = coast;
  out.level = state.level;
  out.leftLy = state.lightYearsLeft;
  return out;
}
