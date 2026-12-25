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
  /**
   * On a course where the ship charges at a star: how much it has, what the gate asks for (1 if it is not said), and what
   * comes in now, a second. After a hit nothing comes in while the collector is folded. `takes` is what
   * the line to a star uses up a second. It is shown in place of the rings.
   */
  charge?: {
    level: number;
    asks?: number;
    light: number;
    isFolded: boolean;
    takes?: number;
  } | null;
  /**
   * There too: the crossing to the next star with the charge there is now, in seconds aboard, or null while the gate
   * is shut. And how many of them each second in the light saves, or null in the dark. With `arrival`, which is the
   * race time at the next star if the ship left now, that is the large number of the clock, with the seconds flown small beside it. It is
   * green while `rate` is more than a second, for then it falls.
   */
  crossing?: { seconds: number | null; rate: number | null; arrival?: number } | null;
  /** Race time. Null in free flight. */
  seconds: number | null;
  /** Seconds in it that going back to a ring has cost. A rise is shown beside the clock. */
  added?: number;
  /** Share of the tank that is full, 0 to 1. */
  fuel: number;
  /** The tank is empty and the engine runs on its reserve. */
  isReserve: boolean;
  hull: number;
  /** 0 where a ship cannot be wrecked: then the hits are shown in place of the hull. */
  hullOf: number;
  hits: number;
  /** Share of light speed, 0 to 1. */
  lightShare: number;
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
  /** A mark in the charge: its name, how far behind a ghost, and what it saves on the crossing, s. */
  | { kind: 'split'; name: string; gap?: Gap | undefined; saved?: number }
  | { kind: 'missed' }
  | { kind: 'hit' }
  | { kind: 'charge' }
  | { kind: 'empty' }
  | { kind: 'gasIn' }
  | { kind: 'gasOut' }
  | { kind: 'camera'; name: string }
  /** Anything else, in a few words, and how long it stays where two seconds are too short. */
  | { kind: 'note'; text: string; seconds?: number };

/** One line for the pilot's hands: words, keys as they are printed on what the pilot holds, and words in red. */
export type Prompt = ReadonlyArray<string | { key: string } | { alarm: string }>;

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

export interface SystemResult {
  /** At the gate, 1 being what opens it. */
  charge: number;
  /** What the clock showed at the gate. The time of the result is with the crossing that comes after it. */
  gate: number;
  /** Each mark on the way, and how far behind the ghost of the headline, or null without one. */
  splits: readonly { name: string; seconds: number; gap: number | null }[];
}

export interface ResultData {
  outcome: 'arrived' | 'wrecked';
  seconds: number;
  rings: { taken: number; of: number };
  /** On a course where the ship charges at a star, in place of the rings. */
  system?: SystemResult | null;
  hits: number;
  /** How often the ship went back to its last ring. */
  returns?: number;
  /** The ship cannot be wrecked on this course, so the result says plainly how often it was hit. */
  isSafe: boolean;
  /** The time to beat, and how many hits a flight that beats it may take. Null where there is none. */
  par: { seconds: number; hits: number | null } | null;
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
