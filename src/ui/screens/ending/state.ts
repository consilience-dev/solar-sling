import { type Signal, signal } from '@preact/signals';
import type { RunState } from '@/contracts';

/** What the player had reached before this run. `null` means not yet. */
export interface Bests {
  score: number | null;
  /** Best score for this run's day, for daily runs. */
  daily: number | null;
}

/** Filled by the app from its saves before the ending shows. */
export const bests: Signal<Bests> = signal({ score: null, daily: null });

/** Where the crew sits, by the share of the stars on offer that it earned. */
export type Table = 'counter' | 'booth' | 'chef';
export interface Seat {
  table: Table;
  stars: number;
  onOffer: number;
}

/** The answer of `run.tableFor`, set by the app before a win shows. Null leaves the table out. */
export const seat: Signal<Seat | null> = signal(null);

/** A won run that was too short for the paint of Extra Spicy, which the player still lacks. Set by the app. */
export const missesSpicyPaint: Signal<boolean> = signal(false);

/**
 * True for a crew the diner's tow truck brought in after too many missed passes. Docking always earns a
 * star there, so an arrival without one is a tow. Mirrors `wasTowedIn` in `sim/run/medals.ts`.
 */
export function isTowed(run: RunState): boolean {
  const last = run.history.at(-1);
  return run.status === 'won' && last?.archetype === 'sgrA' && last.medal === 0;
}

/** Counts that `RunState` does not keep, for a more detailed score. */
export interface Tally {
  perfects: number;
  pickups: number;
  cleanRings: number;
  demolished: number;
  flowSeconds: number;
}

/** Optional. Without it these points share one line, so the sum is right either way. */
export const tally: Signal<Tally | null> = signal(null);
