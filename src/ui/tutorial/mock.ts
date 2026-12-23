import { signal } from '@preact/signals';
import { NO_ASSISTS, type TutorialStore } from './model';

/** A tutorial store whose actions only change what is shown, for previews and tests. */
export function createMockTutorial(): TutorialStore {
  const store: TutorialStore = {
    prompt: signal(null),
    hint: signal(null),
    seenHints: signal(new Set()),
    assists: signal(NO_ASSISTS),
    stop: signal(null),
    spot: signal(null),
    tags: signal([]),
    ship: signal(null),
    shown: signal(null),
    actions: {
      skip: () => {
        store.prompt.value = null;
      },
      next: () => {
        store.stop.value = null;
      },
      startSchool: () => {},
      setAssists: (change) => {
        store.assists.value = { ...store.assists.value, ...change };
      },
    },
  };
  return store;
}
