import type { RaceCourse } from '../ring-race/index';

/** The one thing that a task teaches. The pilots of the lessons fly by it. */
export type LessonMove =
  'stop' | 'push' | 'swing' | 'weave' | 'dodge' | 'break' | 'stall' | 'glide' | 'leave' | 'charge';

/** Why a try is over without a pass. `move`: the ship got there, but without what the task is about. */
export type Miss = 'past' | 'hit' | 'time' | 'move';

/** The times for the second and the third mark, s. */
export interface MarkTimes {
  good: number;
  best: number;
}

/** One short flight from a fixed start, to be tried again and again. Plain data. */
export interface LessonTask {
  move: LessonMove;
  leg: RaceCourse;
  /** The try is over after so many seconds. */
  limit: number;
  /** What the ship must have done on the way. */
  needs?: 'sling' | 'dodge' | 'break' | 'stall' | 'glide';
  /** What ends the try at once, beside the time: flying past the gate, or running into something. */
  endsOn: readonly ('past' | 'hit')[];
  /** So far along z the pilot who shows it makes the move, cu, for moves that nothing on the way asks for. */
  at?: number;
}
