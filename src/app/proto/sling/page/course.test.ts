import { expect, it } from 'vitest';
import { enterSystem, fixtureSystem, newRun } from '../sim';
import { Course } from './course';

const start = () => enterSystem(fixtureSystem(0), newRun());

it('is good when it comes into a ring that still pays, and ends there', () => {
  const s = start();
  const course = new Course();
  course.update(s);
  expect(course.isGood).toBe(true);
  const [x, y] = course.points.slice(2 * course.count - 2, 2 * course.count);
  expect(Math.hypot(x! + 70, y! + 165)).toBeLessThanOrEqual(34);
  s.used.fill(1);
  course.update(s);
  expect(course.isGood).toBe(false);
});

it('is good through the gate and nowhere else on the rim', () => {
  const s = start();
  s.used.fill(1);
  const course = new Course();
  const aim = (bearing: number) => {
    s.x = 235 * Math.sin(bearing);
    s.y = 235 * Math.cos(bearing);
    s.bearing = bearing;
    course.update(s);
    return course.isGood;
  };
  expect(aim(s.system.gate.bearing)).toBe(true);
  expect(aim(s.system.gate.bearing + 1)).toBe(false);
});
