import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Crew, Tried } from '../src/bots/routes/search';
import type { Arrival } from '../src/bots/routes/track';

/** What every worker has to know once. */
export interface Task {
  track: string;
  hasBoosts: boolean;
  /** Where a pilot may arrive, or null if the ship always begins where the map does. */
  arrival: Arrival | null;
}

/** Workers that share the flights of a report. What comes out does not depend on how many there are. */
export function hireCrew(task: Task, hands = cpus().length): { crew: Crew; dismiss: () => void } {
  const file = new URL('./route-worker.ts', import.meta.url);
  // A worker does not inherit the loader that reads TypeScript.
  const boot = `import('tsx/esm/api').then(({ register }) => { register(); return import(${JSON.stringify(file.href)}); });`;
  const workers = Array.from(
    { length: hands },
    () => new Worker(boot, { eval: true, workerData: task }),
  );
  const crew: Crew = (jobs) =>
    new Promise((resolve, reject) => {
      const done: Tried[][] = [];
      let next = 0;
      let left = jobs.length;
      if (left === 0) resolve(done);
      for (const worker of workers) {
        let job = -1;
        const give = () => {
          if (next >= jobs.length) return;
          job = next++;
          worker.postMessage(jobs[job]);
        };
        worker.removeAllListeners();
        worker.on('error', reject);
        worker.on('message', (tried: Tried[]) => {
          done[job] = tried;
          left -= 1;
          if (left === 0) resolve(done);
          else give();
        });
        give();
      }
    });
  return { crew, dismiss: () => workers.forEach((w) => void w.terminate()) };
}
