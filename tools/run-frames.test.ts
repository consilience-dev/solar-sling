import { expect, it } from 'vitest';
import { codeOf, momentsOf, stepsOf } from './run-frames-plan.mjs';

it('reads the steps of a hand at the keys', () => {
  expect(stepsOf('w+Space:2.5:start  -:1')).toEqual([
    { keys: ['w', 'Space'], seconds: 2.5, name: 'start' },
    { keys: [], seconds: 1, name: null },
  ]);
  expect(['w', '3', 'space', 'Shift', 'left', 'KeyQ'].map(codeOf)).toEqual([
    'KeyW',
    'Digit3',
    'Space',
    'ShiftLeft',
    'ArrowLeft',
    'KeyQ',
  ]);
  for (const wrong of ['w', 'w:x', ':1']) expect(() => stepsOf(wrong)).toThrow('Not a step');
});

it('takes pictures closer together round the gate and the arrival, in order and none twice', () => {
  const times = momentsOf({ gate: 10, aboard: 20, every: 2, close: 0.5 });
  expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  for (const t of [2, 7, 7.5, 9.5, 10, 14, 16, 27, 30.5, 34, 38]) expect(times).toContain(t);
  for (const t of [6.5, 14.5, 26.5, 34.5, 39]) expect(times).not.toContain(t);
  expect(() => momentsOf({ gate: 10, aboard: 20, every: 0, close: 1 })).toThrow();
});
