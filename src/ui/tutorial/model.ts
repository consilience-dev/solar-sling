import type { Signal } from '@preact/signals';
import type { HintId, LessonLineId, LessonNoteId, TutorialLine } from '@/content';

/** A control the player is asked to use. The card shows it for the device in use. */
export type Control = 'anchor' | 'reel' | 'steer' | 'flightSteer' | 'boost' | 'dodge';

/** What the lesson asks for right now. */
export interface Prompt {
  line: LessonLineId;
  /** Verdict on what just happened. */
  note: LessonNoteId | null;
  tone: 'neutral' | 'good' | 'bad';
  control: Control | null;
  /** The moment has come: letting go right now is a good release. */
  now: boolean;
  /** Position in the lesson, from 0. */
  step: number;
  steps: number;
}

export interface Assists {
  /** One press anchors, the next lets go. */
  toggleTether: boolean;
  longPreview: boolean;
  slowFirstSling: boolean;
}

/** Parts of the screen a lesson can point at. Each is marked with `data-point` where it is drawn. */
export type PanelName =
  | 'speed'
  | 'place'
  | 'route'
  | 'journey'
  | 'heat'
  | 'hull'
  | 'fuel'
  | 'boost'
  | 'dodge'
  | 'cargo'
  | 'scrap'
  | 'exotic'
  | 'stars'
  | 'purse'
  | 'offers'
  | 'systemCard'
  | 'choices';

/** What a lesson points at: a part of the screen, or something in the world. */
export type Subject =
  | { kind: 'panel'; name: PanelName }
  | { kind: 'ship' }
  /** The ship on its line, the world it swings around, and the arrow it would leave along. */
  | { kind: 'release' }
  /** Slingshot stage: a body with its ring, by id. */
  | { kind: 'body'; id: number }
  | { kind: 'pickup'; id: number }
  /** Flight: index in `leg.hazards`. */
  | { kind: 'hazard'; index: number }
  /** Flight: the next ring of the destination. */
  | { kind: 'gate' };

/**
 * One moment at which the game stands still. The crew says one thing and points at it, and the game goes on
 * when the player has pressed on, used the control named here, or let go of the line.
 */
export interface Stop extends TutorialLine {
  subject: Subject | null;
  until: 'next' | Control | 'letGo';
}

/** A round place on the screen. `x` and `y` are shares of its width and height, `r` is a share of its height. */
export interface Spot {
  x: number;
  y: number;
  r: number;
}

/** One word beside a thing in the world that the player has not met often. */
export interface Tag extends Spot {
  id: string;
  word: string;
  tone: 'good' | 'bad' | 'neutral';
}

export type SchoolLesson = 'swing' | 'flight';

/** Everything the tutorial shows and calls. The app owns the signals; assign new objects to update them. */
export interface TutorialStore {
  prompt: Signal<Prompt | null>;
  /** A first-time hint. It covers the prompt while it is up. */
  hint: Signal<HintId | null>;
  /** Hints the player has already been given. */
  seenHints: Signal<ReadonlySet<HintId>>;
  assists: Signal<Assists>;
  /** The game stands still for this. It covers the prompt and the hint while it is up. */
  stop: Signal<Stop | null>;
  /** Where the world thing that the stop points at is now. Null when it is out of the picture. */
  spot: Signal<Spot | null>;
  tags: Signal<readonly Tag[]>;
  /** Where the ship is, for what is drawn beside it. Null while no ship is flying. */
  ship: Signal<Spot | null>;
  /** Counters that a first run has explained so far. Null shows everything. */
  shown: Signal<ReadonlySet<PanelName> | null>;
  actions: {
    /** The player has read the stop, or skips it without doing what it asks. */
    next(isSkipped?: boolean): void;
    skip(): void;
    startSchool(lesson: SchoolLesson): void;
    setAssists(assists: Partial<Assists>): void;
  };
}

export const NO_ASSISTS: Assists = {
  toggleTether: false,
  longPreview: false,
  slowFirstSling: false,
};
