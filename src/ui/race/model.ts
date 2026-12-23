/**
 * Everything the display of a race is told. It draws and works nothing out: gaps, speeds against light, medals
 * and tips arrive as they are to be shown. Numbers are plain; only their wording happens here (`text.ts`).
 */

/** Both ways to say how fast the stream is. The mode works them out from its one number. */
export interface LightSpeed {
  /** Share of light speed, 0 to 1. */
  share: number;
  /** Light-years flown for each year on the ship. */
  yearsPerYear: number;
}

/** Read on every frame. */
export interface FlightData {
  /** The ship's own speed, the number the pilot's hands change. */
  speed: number;
  /** Rings taken, and rings there are. Null in free flight, which counts nothing. */
  rings: { taken: number; of: number } | null;
  /** Race time. Null in free flight. */
  seconds: number | null;
  /** Share of the tank that is full, 0 to 1. */
  fuel: number;
  /** The tank is empty and the engine runs on its reserve. */
  isReserve: boolean;
  hull: number;
  hullOf: number;
  /** Share of light speed, 0 to 1. */
  lightShare: number;
  /** Seconds until the race is given up, once that is close. Null before. */
  secondsLeft: number | null;
}

/** A gap in seconds to somebody else's flight. Below zero the pilot is ahead. */
export interface Gap {
  name: string;
  /** Colour of the ghost in the picture, as CSS. */
  color: string;
  seconds: number;
}

/** Something that has just happened. It is shown for about two seconds. */
export type Notice =
  | { kind: 'ring'; gap?: Gap | undefined }
  | { kind: 'missed' }
  | { kind: 'hit' }
  | { kind: 'charge' }
  | { kind: 'empty' }
  | { kind: 'gasIn' }
  | { kind: 'gasOut' }
  | { kind: 'camera'; name: string }
  /** Anything else, in a few words. */
  | { kind: 'note'; text: string };

/** One line for the pilot's hands: words, and keys as they are printed on what the pilot holds. */
export type Prompt = ReadonlyArray<string | { key: string }>;

/** One row of the list of keys, with the names as they are printed on what the pilot holds. */
export interface KeyRow {
  keys: readonly string[];
  does: string;
}

export type MedalTone = 'bronze' | 'silver' | 'gold' | 'expert';

/** Another flight of the same track, on the result. */
export interface Rival {
  id: string;
  name: string;
  color: string;
  seconds: number;
  /** Rings it missed. Missed rings count before time. */
  missed: number;
  /** The pilot's time less this one. Below zero the pilot was faster. */
  gap: number;
  isBeaten: boolean;
  canWatch: boolean;
}

export interface ResultData {
  outcome: 'arrived' | 'towed' | 'wrecked';
  seconds: number;
  rings: { taken: number; of: number };
  hits: number;
  /** Null when none was won. */
  medal: { name: string; tone: MedalTone } | null;
  /** The pilot's best before this flight, or null when there was none. */
  best: { seconds: number; missed: number } | null;
  /** This flight is the new best. */
  isBest: boolean;
  /** The flight that the headline compares with, one of `rivals`. */
  against: string | null;
  rivals: readonly Rival[];
  start: LightSpeed;
  end: LightSpeed;
  /** One line on what to try next. */
  tip: string;
  /** Why this flight is not kept as a best. Empty when it is. */
  uncounted: string;
  /** The numbers of the flight as one line, to copy. Empty hides the button. */
  report: string;
}

export interface RaceActions {
  again(): void;
  next(): void;
  watch(rival: string): void;
}

/** What the buttons of the result are called on the device in use. */
export interface ResultKeys {
  again: string;
  next: string;
}
