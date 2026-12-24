import { describe, expect, it } from 'vitest';
import { createRace, idle, RACE_TUNING, type RaceCourse, stepRace } from '../ring-race/index';
import {
  count,
  type LessonTask,
  noProgress,
  type Progress,
  type Verdict,
  verdictOf,
} from './index';

const buoy: RaceCourse = {
  seed: 0,
  length: 300,
  gates: [],
  destination: { x: 0, y: 0, z: 100, radius: 80, name: 'A buoy', rest: 30 },
  rocks: [],
  wisps: [],
  orbs: [],
  isSafe: true,
  entrySpeed: 0,
};
const task: LessonTask = { move: 'stop', leg: buoy, limit: 5, endsOn: ['past', 'hit'] };

/** Flies a straight way with hands off from the entry speed of the course. */
function drift(leg: RaceCourse, more: Partial<LessonTask> = {}): { verdict: Verdict; z: number } {
  const s = createRace(leg, 0.8, { ...RACE_TUNING });
  let verdict: Verdict | null = null;
  while (verdict === null) {
    stepRace(s, idle());
    verdict = verdictOf({ ...task, leg, ...more }, s);
  }
  return { verdict, z: s.z };
}

describe('a course', () => {
  it('may set its own entry speed, or leave it to the ship', () => {
    expect(createRace(buoy, 0.8).vz).toBe(0);
    expect(createRace({ ...buoy, entrySpeed: 260 }, 0.8).vz).toBe(260);
    const { entrySpeed: _, ...plain } = buoy;
    expect(createRace(plain, 0.8).vz).toBe(RACE_TUNING.entrySpeed);
  });

  it('may end at a buoy, which takes a slow ship inside it and lets a fast one pass', () => {
    const slow = drift({ ...buoy, entrySpeed: 20 });
    expect(slow.verdict).toBe('passed');
    expect(slow.z).toBeGreaterThan(19);
    expect(slow.z).toBeLessThan(21);
    expect(drift({ ...buoy, entrySpeed: 40 }, { endsOn: [] }).verdict).toBe('time');
  });
});

describe('a try', () => {
  const { rest: _, ...gate } = buoy.destination;
  const fast = { ...buoy, entrySpeed: 200 };

  it('is missed at once past the gate or on a rock, where the task says so', () => {
    const aside = { ...fast, destination: { ...gate, x: 120 } };
    expect(drift(aside).verdict).toBe('past');
    expect(drift(aside, { endsOn: [] }).verdict).toBe('time');
    const rock = { x: 0, y: 0, z: 60, radius: 10, vx: 0, vy: 0, vz: 0 };
    expect(drift({ ...fast, destination: gate, rocks: [rock] }).verdict).toBe('hit');
  });

  it('is not passed without the move that it is about', () => {
    const through = { ...fast, destination: gate };
    expect(drift(through).verdict).toBe('passed');
    expect(drift(through, { needs: 'sling' }).verdict).toBe('move');
  });
});

describe('marks', () => {
  const run = (tries: readonly (number | null)[], isTimed: boolean): Progress =>
    tries.reduce<Progress>(
      (was, seconds) =>
        count(
          was,
          seconds === null ? 'past' : 'passed',
          seconds ?? 0,
          isTimed ? { good: 5, best: 3 } : null,
        ),
      noProgress(),
    );

  it('go by the time, and a mark that is won stays', () => {
    expect(run([null], true).marks).toBe(0);
    expect(run([6], true).marks).toBe(1);
    expect(run([5], true).marks).toBe(2);
    expect(run([3, 6, null], true)).toMatchObject({ marks: 3, best: 3, tries: 3, running: 0 });
  });

  it('or by tries: passed, passed first, and three times running', () => {
    expect(run([null, 4], false).marks).toBe(1);
    expect(run([4], false).marks).toBe(2);
    expect(run([null, 4, 4], false).marks).toBe(2);
    expect(run([null, 4, 4, null, 4], false).marks).toBe(2);
    expect(run([null, 4, 4, 4], false).marks).toBe(3);
  });
});
