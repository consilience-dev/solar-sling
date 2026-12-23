import { type Signal, signal } from '@preact/signals';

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
