/** One of the hands of `route-report.ts`: flies the jobs that it is sent. */
import { parentPort, workerData } from 'node:worker_threads';
import { type Job, work } from '../src/bots/routes/search';
import { placeOf, SHIP, WITHOUT_BOOSTS } from '../src/bots/routes/track';
import type { Task } from './route-crew';
import { trackOf } from './route-tracks';

const { track, hasBoosts, arrival } = workerData as Task;
const place = placeOf(
  { ...trackOf(track), arrival: arrival ?? undefined },
  hasBoosts ? SHIP : WITHOUT_BOOSTS,
);
parentPort!.on('message', (job: Job) => parentPort!.postMessage(work(place, job)));
