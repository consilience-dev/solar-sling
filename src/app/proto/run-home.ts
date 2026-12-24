import { hashString } from '@/core/prng';
import type { ghosts, momentum } from '@/sim';

const TUNING = { prefix: 'solar-sling.run.' };

/** Where the player's best runs are kept, as run codes. A shared list per course can be another one later. */
export interface RunHome {
  read(key: string): string | null;
  write(key: string, code: string): void;
}

/**
 * The browser's own storage. It may refuse inside a frame or when it is full: such a run is then kept only for as long
 * as the page is open.
 */
export function deviceHome(storage: () => Storage = () => localStorage): RunHome {
  const visit = new Map<string, string>();
  return {
    read(key) {
      const here = visit.get(key);
      if (here !== undefined) return here;
      try {
        return storage().getItem(TUNING.prefix + key);
      } catch {
        return null;
      }
    },
    write(key, code) {
      visit.set(key, code);
      try {
        storage().setItem(TUNING.prefix + key, code);
      } catch {
        // It is still there for this visit.
      }
    },
  };
}

/** One best for each course and for each way the ship is set, because only those compare. */
export function runKey(
  { kind, id, options }: Readonly<ghosts.CourseChoice>,
  tuning: Readonly<momentum.FlightTuning>,
): string {
  const sorted = (of: object): string => JSON.stringify(Object.entries(of).sort());
  return `${kind}-${id}-${hashString(sorted(options))}-${hashString(sorted(tuning))}`;
}
