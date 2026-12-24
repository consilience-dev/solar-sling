/** All that the display of a crossing is told. The page works everything out, on the ship's own clock. */

/** In the order they are flown. */
export type Section = 'burn' | 'coast' | 'brake';

/** What a crossing will be, known from the moment the ship leaves. */
export interface CrossingPlan {
  lightYears: number;
  topLevel: number;
  /** The top level of a full burn over this distance. It sets how high the ladder is. */
  fullLevel: number;
  /** Seconds are the ship's, years are the galaxy's. */
  sections: Readonly<Record<Section, { seconds: number; years: number }>>;
  /** Seconds aboard with twice the charge, or null after a full burn, which more charge would not shorten. */
  withTwice: number | null;
  /** In a run, the seconds aboard before this crossing. The timeline then leads with the clock of the whole run. */
  before?: number;
  /**
   * Another crossing, marked on the ladder. `color` is CSS. One of the pilot's own, such as "Last time", goes by its
   * name alone; any other is called a ghost.
   */
  ghost: { name: string; color: string; topLevel: number; isOwn: boolean } | null;
}

/** Read on every frame. */
export interface CrossingNow {
  part: Section | 'arrived';
  /** The ship is turning end for end. */
  isTurning: boolean;
  level: number;
  yearsOutside: number;
  /** On the ship's clock. An estimate, never a limit. */
  secondsLeft: number;
}
