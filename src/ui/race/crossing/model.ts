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
  /** Another pilot's crossing, marked on the ladder. `color` is CSS. */
  ghost: { name: string; color: string; topLevel: number } | null;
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
