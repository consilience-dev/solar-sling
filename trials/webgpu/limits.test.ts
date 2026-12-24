import { expect, it } from 'vitest';
import { Limits } from './limits';

const run = (...frames: [number, number, number, number][]) => {
  const limits = new Limits();
  for (const [count, frame, own, card] of frames)
    for (let i = 0; i < count; i++) limits.add(frame, own, card);
  return limits;
};

it('names what makes frames late', () => {
  expect(run([1000, 16.7, 3, 9]).worst).toBe(null);
  expect(run([900, 16.7, 3, 9], [100, 33, 3, 24]).worst).toBe('graphics');
  expect(run([900, 16.7, 3, 9], [100, 33, 25, 9]).worst).toBe('processor');
  // Both parts were quick, and the frame still came late: another program had the computer.
  expect(run([900, 16.7, 3, 9], [100, 50, 3, 9]).worst).toBe('outside');
});
it('tells it in lines', () => {
  expect(run([90, 16.7, 2, 10], [10, 33, 2, 20]).lines(412.4)).toEqual([
    'Per frame: processor 2.0 ms, graphics 11.0 ms',
    'Late frames: 10.0% (graphics 10, processor 0, outside this page 0)',
    'Held back by: the graphics',
    "This page's own graphics memory: about 412 MB",
  ]);
});
