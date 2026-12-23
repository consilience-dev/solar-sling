import type { Signal } from '@preact/signals';
import type { HintId, LessonLineId, LessonNoteId } from '@/content';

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

export type SchoolLesson = 'swing' | 'flight';

/** Everything the tutorial shows and calls. The app owns the signals; assign new objects to update them. */
export interface TutorialStore {
  prompt: Signal<Prompt | null>;
  /** A first-time hint. It covers the prompt while it is up. */
  hint: Signal<HintId | null>;
  /** Hints the player has already been given. */
  seenHints: Signal<ReadonlySet<HintId>>;
  assists: Signal<Assists>;
  actions: {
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
