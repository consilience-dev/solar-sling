/** What the timeline of a run is told. The page works it all out. A difference below zero means that this run won. */

/** What the ship did in a stretch of time: flew by hand, or burnt, coasted or braked on its way to another star. */
export type Doing = 'fly' | 'burn' | 'coast' | 'brake';
export interface Stretch {
  doing: Doing;
  /** On the ship's clock. */
  seconds: number;
}

/**
 * The finish line's clock in two parts, as the run keeps it: the years that light takes, which are the same for
 * everybody, and the seconds beyond them.
 */
export interface FinishTime {
  years: number;
  seconds: number;
}

/** Seconds that this run took more than the other, on each clock. */
export interface Difference {
  ship: number;
  finish: number;
}

/** A system, or a crossing to the next one. */
export interface RunPart {
  name: string;
  /** Where it is, inside a sentence: "at the Lighthouse", "on the crossing". */
  where: string;
  /** One fact that explains the time: "left with charge 2.4", "top level 26.0". */
  note: string;
  /** On the ship's clock, in order. */
  stretches: readonly Stretch[];
  finish: FinishTime;
  /** Null when there is nothing to compare with. */
  difference: Difference | null;
}

export interface RunTimeline {
  parts: readonly RunPart[];
  /** The run that this one is compared with, stretch by stretch. `isOwn` is an earlier run of the pilot's. */
  against: { name: string; isOwn: boolean; stretches: readonly Stretch[] } | null;
  /** What another choice would have done, or empty. */
  tip: string;
  /** Why this run is not compared or kept, or empty. */
  uncounted: string;
}
