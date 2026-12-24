import { STEP_SECONDS } from '../../flight/index';
import {
  createRace,
  menderPilot,
  type Pilot,
  type Race,
  type RaceTuning,
  racerPilot,
  slingerPilot,
  stepRace,
} from '../ring-race/index';
import { lessonPilot } from './pilots';
import { type Verdict, verdictOf } from './rules';
import type { LessonTask, MarkTimes } from './types';

const TUNING = {
  /** Rapidity of the stream. No lesson goes by it. */
  entryW: 0.8,
  /** The second mark is the time of the slinger at this speed, cu/s, and so much more. */
  slinger: 260,
  spare: 1.1,
  /** The speeds at which the others fly for the third mark, cu/s. */
  racers: [300, 346],
  shown: [260, 320, 400],
};

/** Flies one try from its start until it is passed or missed. */
export function flyTask(
  task: LessonTask,
  pilot: Pilot,
  tuning: RaceTuning,
): { verdict: Verdict; race: Race } {
  const race = createRace(task.leg, TUNING.entryW, { ...tuning });
  let verdict: Verdict | null = null;
  while (verdict === null) {
    stepRace(race, pilot(race));
    verdict = verdictOf(task, race);
  }
  return { verdict, race };
}

/**
 * What the test pilots need for a task: flown here and now, in some hundredths of a second, and not written down, so that
 * a change to the ship or to a map never leaves an old time behind.
 */
export function markTimes(task: LessonTask, tuning: RaceTuning): MarkTimes {
  const { slinger, spare, racers, shown } = TUNING;
  const timeOf = (pilot: Pilot): number => {
    const { verdict, race } = flyTask(task, pilot, tuning);
    return verdict === 'passed' ? race.seconds : Number.POSITIVE_INFINITY;
  };
  const show = timeOf(lessonPilot(task));
  const swung = timeOf(slingerPilot(slinger));
  const others = [
    ...racers.flatMap((speed) => [racerPilot(speed), menderPilot(speed)]),
    ...shown.map((speed) => lessonPilot(task, { speed })),
  ].map(timeOf);
  // Where the slinger does without the move of the lesson, the pilot who shows it sets the time.
  const good = spare * (swung < Number.POSITIVE_INFINITY ? swung : show);
  // A step more, so that who flies as well as the best has the mark.
  return { good, best: Math.min(show, swung, ...others) + STEP_SECONDS };
}
