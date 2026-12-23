import { signal } from '@preact/signals';
import { NO_ASSISTS, type SchoolLesson, type TutorialStore } from '@/ui/tutorial/model';
import type { Coach } from './coach';

/** The live store behind the tutorial's part of the interface. `actions` is filled in once the coach exists. */
export function createTutorialStore(): TutorialStore {
  return {
    prompt: signal(null),
    hint: signal(null),
    seenHints: signal(new Set()),
    assists: signal(NO_ASSISTS),
    stop: signal(null),
    spot: signal(null),
    tags: signal([]),
    ship: signal(null),
    shown: signal(null),
    actions: {} as TutorialStore['actions'],
  };
}

/** Fills in what the cards and Flight School can ask for. */
export function connectTutorial(
  store: TutorialStore,
  coach: Coach,
  startSchool: (lesson: SchoolLesson) => void,
): void {
  Object.assign(store.actions, {
    skip: () => coach.skip(),
    next: (isSkipped) => coach.next(isSkipped),
    setAssists: (change) => coach.setAssists(change),
    startSchool,
  } satisfies TutorialStore['actions']);
}
