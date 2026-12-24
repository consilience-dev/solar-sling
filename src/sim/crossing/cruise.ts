import { clamp } from '@/core/dmath';
import type { Crossing } from './index';

/**
 * How a crossing is shown. The burn and the brake take as long on the screen as they do aboard. The coast is cut
 * short, as a film cuts, and then it is called the cruise: the ship's clock still counts every second of it.
 */

export const CRUISE_TUNING = {
  /** s on the screen for a coast of any length. A shorter one is shown as it is. */
  coast: 2,
};

/** What of a crossing the screen shows, in seconds of the player's own time. */
export interface Showing {
  readonly burn: number;
  readonly coast: number;
  readonly total: number;
  /** So many seconds aboard go by in each second of the coast that is shown. */
  readonly rate: number;
}

/** `coast` is the longest that a coast is shown for, s. Infinity shows it second for second. */
export function showingOf(c: Crossing, coast = CRUISE_TUNING.coast): Showing {
  const shown = Math.min(c.coast, coast);
  return {
    burn: c.burn,
    coast: shown,
    total: 2 * c.burn + shown,
    rate: shown > 0 ? c.coast / shown : 1,
  };
}

/** The ship's clock after `shown` seconds on the screen. */
export function aboardAfter(c: Crossing, { burn, coast, total, rate }: Showing, shown: number) {
  // The end is exact, or the ship would never quite arrive.
  if (shown >= total) return c.aboard;
  return shown + clamp(shown - burn, 0, coast) * (rate - 1);
}

/** The time on the screen when the ship's clock stands at `aboard`. */
export function shownAfter(c: Crossing, { burn, total, rate }: Showing, aboard: number) {
  if (aboard >= c.aboard) return total;
  return aboard - clamp(aboard - burn, 0, c.coast) * (1 - 1 / rate);
}
