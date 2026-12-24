import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { ghosts, momentum } from '@/sim';
import { buildCourse, chooseCourse } from './courses';

await fetchAllMaps();

const ENTRY_W = 0.8;
const TUNING = { ...momentum.FLIGHT_TUNING, startFuel: 100, keelBite: 0 };
/** More than all the flights of a course together. */
const MOST_FRAMES = 1000;

function make(number: number, stepsAFrame: number) {
  const course = chooseCourse(number, 1);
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
  it.each([2, 3, 4, 6, 7])('make a ladder on course %i, each at least 10%% faster', (number) => {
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
    expect(make(4, 77).maker.runs).toEqual(make(4, 500).maker.runs);
  });

  it('take every needed ring in the mist too', () => {
    const { maker, leg } = make(1, 200);
    expect(maker.runs.length).toBeGreaterThan(1);
    expect(maker.runs.every((run) => ghosts.resultOf(run, leg).missed === 0)).toBe(true);
  });
});
