import { expect, it } from 'vitest';
import { codeOf, eventsOf, holdsOf, momentsOf, stepsOf } from './run-frames-plan.mjs';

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

it('reads keys on the clock of a flight, which may overlap', () => {
  expect(holdsOf('Space 0-2.56, d 3.38+0.5,V 3.5 - 4')).toEqual([
    { code: 'Space', from: 0, to: 2.56 },
    { code: 'KeyD', from: 3.38, to: 3.88 },
    { code: 'KeyV', from: 3.5, to: 4 },
  ]);
  expect(holdsOf('')).toEqual([]);
  for (const wrong of ['D', 'D 3', 'D 3-2', 'D x+1', '3+1'])
    expect(() => holdsOf(wrong)).toThrow('Not a key');
  expect(() => holdsOf('D 1-3, D 2-4')).toThrow('held twice');
  expect(holdsOf('D 1-2, D 2-4')).toHaveLength(2);
});

it('puts keys, lines and pictures of a flight in order, and stops at its end', () => {
  const holds = holdsOf('D 0.5+1, V 1.5-9');
  const events = eventsOf({ holds, shots: [1.2], every: 1, end: 2, frame: 0.1 });
  expect(events.map(({ frame }) => frame)).toEqual([5, 10, 12, 15, 20]);
  expect(events.map(({ isLine }) => isLine)).toEqual([false, true, true, false, true]);
  expect(events.filter(({ isShot }) => isShot).map(({ frame }) => frame)).toEqual([12]);
  expect(events[3]).toMatchObject({ up: ['KeyD'], down: ['KeyV'] });
});
