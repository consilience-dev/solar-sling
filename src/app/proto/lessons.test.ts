import { describe, expect, it } from 'vitest';
import { ghosts, lessons, momentum } from '@/sim';
import { isFreeFlight } from './adapter';
import {
  buildCourse,
  chooseCourse,
  courseOf,
  courseTitle,
  FIRST_RINGS,
  FREE_FLIGHT,
  LESSON_FLIGHTS,
  LESSONS_AT,
  lessonAt,
  nextCourse,
  ROW,
} from './courses';
import { GhostWatch } from './ghost-watch';
import { flyLesson, readProgress } from './lessons';

const NUMBERS = LESSON_FLIGHTS.map((_, i) => LESSONS_AT + i);

describe('the lessons on the page', () => {
  it('lead from one to the next, and then to the first course', () => {
    const walk = [LESSONS_AT];
    while (walk.at(-1)! < FIRST_RINGS) walk.push(nextCourse(walk.at(-1)!));
    expect(walk).toEqual([...NUMBERS, FIRST_RINGS]);
    expect(courseTitle(LESSONS_AT)).toBe('Lesson');
    expect(lessonAt(ROW)).toBeUndefined();
  });

  it('are flights with an end, unlike open space and the row', () => {
    for (const n of NUMBERS) expect(isFreeFlight(buildCourse(chooseCourse(n, 1)))).toBe(false);
    for (const n of [ROW, FREE_FLIGHT])
      expect(isFreeFlight(buildCourse(chooseCourse(n, 1)))).toBe(true);
  });

  it('lead to four courses where nothing can wreck the ship', () => {
    for (const n of [1, 2, 3, 4]) expect(buildCourse(chooseCourse(n, 1)).isSafe).toBe(true);
  });

  it.each(NUMBERS)('%i is shown by a flight that can be watched and passes', (number) => {
    const run = flyLesson(number, 0.8, { startFuel: 100 })!;
    const leg = courseOf(run)!;
    const watch = GhostWatch.of(run, leg)!;
    watch.goTo(ghosts.secondsOf(run));
    watch.frame(0);
    expect(lessons.verdictOf(lessonAt(number)!.flight, watch.flight)).toBe('passed');
    expect(watch.flight.hits).toBe(0);
  });

  it('keep the marks, and nothing that is broken or older', () => {
    const flights = { 'stop-0': { ...lessons.noProgress(), tries: 2, marks: 1 } };
    const text = (version: number, kept: object): string =>
      JSON.stringify({ version, flights: kept });
    expect(readProgress(text(1, flights))).toEqual(flights);
    expect(readProgress(text(0, flights))).toEqual({});
    expect(readProgress(text(1, { a: { tries: 'x' }, ...flights }))).toEqual(flights);
    expect(readProgress(text(1, { a: null }))).toEqual({});
    for (const broken of [null, '', '7', '{"version":1}']) expect(readProgress(broken)).toEqual({});
  });

  it('point the push mark to the far side of the gate from the drift', () => {
    const s = { x: 0, y: 0, z: 0, vx: 50, vy: 0, vz: 0 };
    expect(momentum.pushTo({ x: 0, y: 0, z: 10 }, s, 160)).toEqual([-50, 0, 160]);
  });
});
