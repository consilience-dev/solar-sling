import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { CoursePicker } from './course-picker';
import {
  buildCourse,
  chooseCourse,
  fetchCourse,
  isFetched,
  LIGHTHOUSE_AT,
  nextCourse,
  PAIR_AT,
} from './courses';

/** The courses that `Next track` leads to from the Lighthouse. */
const [ONE, TWO, THREE] = [PAIR_AT, 1, 2] as const;

const later = (): Promise<void> => new Promise((done) => setTimeout(done, 5));

/** Courses that come, or do not, when the test says so. */
function page(first: number) {
  const seen = { opened: [] as number[], failures: 0 };
  const waiting = new Map<number, { come(): void; fail(): void }>();
  const here = new Set([first]);
  const picker = new CoursePicker(first, {
    isHere: (course) => here.has(course),
    fetch: (course) =>
      new Promise((resolve, reject) => {
        waiting.set(course, {
          come() {
            here.add(course);
            resolve();
          },
          fail: () => reject(new Error('gone')),
        });
      }),
    open: (course) => seen.opened.push(course),
    failed: () => {
      seen.failures += 1;
    },
  });
  return { picker, seen, waiting, next: () => picker.pick(nextCourse(picker.wanted)) };
}

describe('picking a course that has to be fetched', () => {
  it.each([
    [1, ONE],
    [2, TWO],
    [3, THREE],
  ])('%i presses at once end that many courses on, with a live ship', async (presses, last) => {
    const opened: momentum.Flight[] = [];
    const picker = new CoursePicker(LIGHTHOUSE_AT, {
      isHere: (course) => isFetched(chooseCourse(course, 1)),
      fetch: async (course) => {
        await later();
        await fetchCourse(chooseCourse(course, 1));
      },
      open: (course) => {
        const leg = buildCourse(chooseCourse(course, 1));
        opened.push(momentum.createFlight(leg, 0.8));
      },
      failed: () => expect.unreachable(),
    });
    for (let i = 0; i < presses; i++) picker.pick(nextCourse(picker.wanted));
    expect(picker.wanted).toBe(last);
    while (picker.isWaiting) await later();
    const ship = opened.at(-1)!;
    expect(ship.leg).toEqual(buildCourse(chooseCourse(last, 1)));
    ship.vx = ship.vy = ship.vz = 0;
    for (let i = 0; i < 120; i++)
      momentum.stepFlight(ship, { ...momentum.idle(), thrust: 1 }, 1 / 120);
    expect(Math.hypot(ship.vx, ship.vy, ship.vz)).toBeGreaterThan(60);
  });

  it('opens only the last that was picked, whichever comes first', async () => {
    const { picker, seen, waiting, next } = page(LIGHTHOUSE_AT);
    next();
    next();
    expect(picker.isWaiting).toBe(true);
    waiting.get(TWO)!.come();
    await later();
    waiting.get(ONE)!.come();
    await later();
    expect(seen.opened).toEqual([TWO]);
    expect(picker.isWaiting).toBe(false);
  });

  it('stays on the course there is when one does not come, and counts from there', async () => {
    const { picker, seen, waiting, next } = page(LIGHTHOUSE_AT);
    next();
    next();
    waiting.get(ONE)!.fail();
    await later();
    expect([seen.failures, picker.isWaiting]).toEqual([0, true]);
    waiting.get(TWO)!.fail();
    await later();
    expect([seen.failures, picker.isWaiting, picker.wanted]).toEqual([1, false, LIGHTHOUSE_AT]);
    expect(seen.opened).toEqual([]);
    next();
    expect(picker.wanted).toBe(ONE);
  });

  it('forgets one that is on its way when the player starts over', async () => {
    const { picker, seen, waiting, next } = page(LIGHTHOUSE_AT);
    next();
    picker.pick(LIGHTHOUSE_AT);
    waiting.get(ONE)!.come();
    await later();
    expect(seen.opened).toEqual([LIGHTHOUSE_AT]);
  });
});
