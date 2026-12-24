import { expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { isFreeFlight } from './adapter';
import {
  buildCourse,
  CANYON_AT,
  CANYON_FREE_AT,
  chooseCourse,
  courseFor,
  FIRST_RINGS,
  nextCourse,
  paceOf,
} from './courses';
import { defaultTuning, GhostRace } from './ghost-race';

await fetchAllMaps();

const MODEL = { startFuel: 100 };

it('has four ghosts in the canyon, a clear step apart, that take every ring', () => {
  const course = chooseCourse(CANYON_AT, 1);
  const leg = buildCourse(course);
  const race = new GhostRace(0.8, MODEL);
  race.start(course, { leg, tuning: defaultTuning(leg, MODEL) });
  for (let frame = 0; frame < 2000 && race.rivals().length < 4; frame++) race.work();
  const lines = race.rivals();
  expect(lines.map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace', 'legend']);
  lines.slice(1).forEach(({ seconds }, i) => {
    expect(seconds).toBeLessThan(lines[i]!.seconds - 2);
  });
  expect(lines.map(({ missed }) => missed)).toEqual([0, 0, 0, 0]);
});

it('goes back and forth between the race and the free flight, and nothing else leads there', () => {
  expect(nextCourse(CANYON_AT)).toBe(CANYON_FREE_AT);
  expect(nextCourse(CANYON_FREE_AT)).toBe(CANYON_AT);
  expect(isFreeFlight(courseFor(CANYON_FREE_AT, 1))).toBe(true);
  for (let n = FIRST_RINGS - 3; n < 40; n++)
    expect([CANYON_AT, CANYON_FREE_AT]).not.toContain(nextCourse(n));
});

it('says how fast the ship is in km a second, and only on a map this small', () => {
  expect(paceOf(courseFor(CANYON_AT, 1), 200)).toBeCloseTo(1);
  expect(paceOf(courseFor(CANYON_FREE_AT, 1), 200)).toBeCloseTo(1);
  expect(paceOf(courseFor(FIRST_RINGS, 1), 200)).toBeNull();
});
