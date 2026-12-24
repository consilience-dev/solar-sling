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

it.each([0.742, 20, 45])(
  'has four ghosts in the canyon at a pull of %d, a clear step apart, that take every ring',
  (weight) => {
    const course = chooseCourse(CANYON_AT, 1, weight);
    const leg = buildCourse(course);
    const race = new GhostRace(0.8, MODEL);
    race.start(course, { leg, tuning: defaultTuning(leg, MODEL) });
    for (let frame = 0; frame < 2000 && race.rivals().length < 4; frame++) race.work();
    const lines = race.rivals();
    expect(lines.map(({ id }) => id)).toEqual(['cadet', 'pilot', 'ace', 'legend']);
    lines.slice(1).forEach(({ seconds }, i) => {
      expect(seconds).toBeLessThan(lines[i]!.seconds - 1.5);
    });
    expect(lines.map(({ missed }) => missed)).toEqual([0, 0, 0, 0]);
  },
);

it('goes back and forth between the race and the free flight, and nothing else leads there', () => {
  expect(nextCourse(CANYON_AT)).toBe(CANYON_FREE_AT);
  expect(nextCourse(CANYON_FREE_AT)).toBe(CANYON_AT);
  expect(isFreeFlight(courseFor(CANYON_FREE_AT, 1))).toBe(true);
  for (let n = FIRST_RINGS - 3; n < 40; n++)
    expect([CANYON_AT, CANYON_FREE_AT]).not.toContain(nextCourse(n));
});

it('says how fast the ship is in km a second, and only on a map this small', () => {
  const at = (n: number, weight?: number) => paceOf(buildCourse(chooseCourse(n, 1, weight)), 200);
  expect(at(CANYON_AT, 0.742)).toBeCloseTo(1);
  // Seen 5.2 times as fast as it happens.
  expect(at(CANYON_AT)).toBeCloseTo(0.193, 3);
  expect(at(CANYON_FREE_AT)).toBeCloseTo(0.193, 3);
  expect(paceOf(courseFor(FIRST_RINGS, 1), 200)).toBeNull();
});
