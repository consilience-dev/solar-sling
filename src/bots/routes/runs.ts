import type { Shape } from './fly';
import type { Clock } from './search';

/** What one plan came to. A steady pilot's is the mean of all their flights, every one of which arrived. */
export interface Run extends Record<Clock, number> {
  name: string;
  shape: Shape;
  /** At the gate. The seconds on the ship's clock are with the shortest crossing. */
  charge: number;
  /** How fast it went past the last star, and its slowest speed in the strong light, cu/s. */
  passing: number;
  inLight: number;
}

/** The runs of either pilot. */
export interface Pilots {
  perfect: Run[];
  steady: Run[];
}

/** Every run that a search found, and the best of the obvious way on each clock. Those of several searches add up. */
export interface Runs extends Pilots {
  obvious: Run[];
  /** Runs that graze no star, as a hand would fly them, from a search for these alone. */
  clear: Pilots;
}

/** For the checks that are made a second time on the roads that a hand can hold. */
export const NO_GRAZE = 'on roads that stay outside 1.1 radii of every star';

export const together = (all: readonly Runs[]): Runs => ({
  perfect: all.flatMap((r) => r.perfect),
  steady: all.flatMap((r) => r.steady),
  obvious: all.flatMap((r) => r.obvious),
  clear: {
    perfect: all.flatMap((r) => r.clear.perfect),
    steady: all.flatMap((r) => r.clear.steady),
  },
});

export const least = (runs: readonly Run[], clock: Clock): Run =>
  runs.reduce((a, b) => (b[clock] < a[clock] ? b : a));

export const percent = (share: number): string => `${(100 * share).toFixed(1)}%`;
/** For a bar, which is a round number. */
export const bar = (share: number): string => `${Math.round(100 * share)}%`;
export const secs = (s: number): string => `${s.toFixed(2)} s`;
export const clockName: Record<Clock, string> = { finish: 'finish clock', ship: "ship's clock" };
