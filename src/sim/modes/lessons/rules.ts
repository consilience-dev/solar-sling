import { clockOf, type Race } from '../ring-race/index';
import type { LessonTask, MarkTimes, Miss } from './types';

const DONE = {
  sling: (s: Race) => s.slings > 0,
  dodge: (s: Race) => s.dodges > 0,
  break: (s: Race) => s.rocksBroken > 0,
  stall: (s: Race) => s.stalls > 0,
  glide: (s: Race) => s.glides > 0,
};

export type Verdict = 'passed' | Miss;

/** What has become of a try after a step of its flight, or null while it goes on. */
export function verdictOf({ needs, endsOn, limit }: LessonTask, s: Race): Verdict | null {
  if (s.outcome === 'arrived') return needs && !DONE[needs](s) ? 'move' : 'passed';
  if (endsOn.includes('hit') && s.hits > 0) return 'hit';
  if (endsOn.includes('past') && s.offer === 'missed') return 'past';
  return clockOf(s) >= limit ? 'time' : null;
}

/** What a pilot has done on one task so far. */
export interface Progress {
  tries: number;
  /** Passes one after another up to now. */
  running: number;
  /** The quickest pass, s, or null before the first. */
  best: number | null;
  /** 0 to 3. A mark that is won stays. */
  marks: number;
}

export const noProgress = (): Progress => ({ tries: 0, running: 0, best: null, marks: 0 });

/** Tries in a row for the third mark of a task without times. */
const RUNNING = 3;

/**
 * Counts a try. The first mark is for a pass, and the others are for its time. A task without times asks for a sure hand
 * instead: passed at the first try, or later twice running, and then three times running.
 */
export function count(
  was: Readonly<Progress>,
  verdict: Verdict,
  seconds: number,
  times: MarkTimes | null,
): Progress {
  const tries = was.tries + 1;
  if (verdict !== 'passed') return { ...was, tries, running: 0 };
  const running = was.running + 1;
  const best = was.best === null ? seconds : Math.min(was.best, seconds);
  const isSecond = times ? seconds <= times.good : tries === 1 || running > 1;
  const isThird = times ? seconds <= times.best : running >= RUNNING;
  const marks = isThird ? 3 : isSecond ? 2 : 1;
  return { tries, running, best, marks: Math.max(was.marks, marks) };
}
