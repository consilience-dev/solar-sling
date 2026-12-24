import { describe, expect, it } from 'vitest';
import { ghosts, momentum } from '@/sim';
import { buildCourse, chooseCourse } from './adapter';

const ENTRY_W = 0.8;
const TUNING = { ...momentum.FLIGHT_TUNING, startFuel: 100 };
/** More than all the flights of a course together. */
const MOST_FRAMES = 1000;

function make(number: number, stepsAFrame: number) {
  // The model's own tuning has a keel, and such a ship has the courses for it.
  const course = chooseCourse(number, 1, true);
  const leg = buildCourse(course);
  const maker = new ghosts.GhostMaker(leg, course, TUNING, ENTRY_W);
  let frames = 0;
  while (!maker.isDone && frames < MOST_FRAMES) {
    maker.work(stepsAFrame);
    frames += 1;
  }
  const seconds = (rung: ghosts.Rung): number =>
    ghosts.secondsOf(maker.runs.find((run) => run.pilot.rung === rung)!);
  return { maker, leg, seconds };
}

describe('the simulated ghosts', () => {
  it.each([2, 3, 5, 6])('make a ladder on ring map %i, each at least 10%% faster', (number) => {
    const { maker, leg, seconds } = make(number, 120);
    expect(maker.isDone).toBe(true);
    expect(maker.runs).toHaveLength(3);
    expect(seconds('pilot')).toBeLessThan(0.9 * seconds('cadet'));
    expect(seconds('ace')).toBeLessThan(0.9 * seconds('pilot'));
    for (const run of maker.runs) {
      expect(ghosts.resultOf(run, leg)).toMatchObject({ arrived: true, missed: 0 });
      expect(ghosts.fitOf(run, { leg, tuning: TUNING, entryW: ENTRY_W })).toBe('same');
    }
  });

  it('are the same whatever the page gives them at a time', () => {
    expect(make(3, 77).maker.runs).toEqual(make(3, 500).maker.runs);
  });

  it('take every needed ring in the mist too', () => {
    const { maker, leg } = make(1, 200);
    expect(maker.runs.length).toBeGreaterThan(1);
    expect(maker.runs.every((run) => ghosts.resultOf(run, leg).missed === 0)).toBe(true);
  });
});
