import { expect, it } from 'vitest';
import { CourseHold } from './course-hold';

const RIGHT = 15;
const LINE = 'Hold pad right for The Pair';

function held(seconds: number, hold = new CourseHold(), isDown = true) {
  let course: number | null = null;
  for (let t = 0; t < seconds - 1e-9; t += 0.05) course ??= hold.update(() => isDown, 0.05);
  return course;
}

it('shows the name at once and goes there after half a second', () => {
  const hold = new CourseHold();
  hold.press(RIGHT, -5, LINE);
  expect(hold.line).toBe(LINE);
  expect(held(0.4, hold)).toBeNull();
  expect(held(0.2, hold)).toBe(-5);
  // Held on, it does not go on to yet another course.
  expect(hold.line).toBeNull();
  expect(held(3, hold)).toBeNull();
});

it('goes nowhere after a slip of the thumb, and leaves the name up for a moment', () => {
  const hold = new CourseHold();
  hold.press(RIGHT, -5, LINE);
  held(0.3, hold);
  expect(held(0.5, hold, false)).toBeNull();
  expect(hold.line).toBe(LINE);
  // The button going down again without a press that counts is not a hold.
  expect(held(0.6, hold)).toBeNull();
  held(1, hold, false);
  expect(hold.line).toBeNull();
});

it('counts anew with each press', () => {
  const hold = new CourseHold();
  hold.press(RIGHT, -5, LINE);
  held(0.4, hold);
  hold.press(RIGHT, 1, LINE);
  expect(held(0.4, hold)).toBeNull();
  expect(held(0.2, hold)).toBe(1);
});
