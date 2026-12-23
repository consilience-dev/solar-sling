import { ghosts, momentum } from '@/sim';
import { buildCourse, chooseCourse, ROW } from './adapter';
import type { Ship } from './commands';
import { defaultTuning } from './ghost-race';

const TUNING = {
  step: 1 / 120,
  /** The pilot needs about 5 s. One that lost its way would keep the page busy for ever, s. */
  longest: 20,
};

/** The two moves that take a whole row of pickups from the side. */
export type RowMove = 'stall' | 'dodge';

/** The simulated pilot's flight along the row, to watch. It is flown here and now, in a few thousandths of a second. */
export function flyRow(
  move: RowMove,
  entryW: number,
  model: Partial<momentum.FlightTuning>,
  ship: Ship = 'keel',
): ghosts.GhostRun | null {
  const course = chooseCourse(ROW, 1);
  const leg = buildCourse(course);
  const flight = momentum.createFlight(leg, entryW, defaultTuning(leg, model, ship));
  // Without rings the nose is all there is to look along.
  const seen = { freeCam: true, lookX: 0, lookY: 0 };
  const recorder = new ghosts.FlightRecorder(flight, course, seen);
  const pilot = momentum.rowPilot(move);
  while (flight.outcome === null && flight.seconds < TUNING.longest) {
    const input = ghosts.roundInput(pilot(flight), flight.tuning);
    momentum.stepFlight(flight, input, TUNING.step);
    recorder.step(input, seen);
  }
  return recorder.finish({ name: `The row by a ${move}`, rung: 'ace', when: 0 });
}
