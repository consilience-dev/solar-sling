import { expect, it } from 'vitest';
import { codeOf, eventsOf, holdsOf, momentsOf, padHoldsOf, stepsOf } from './run-frames-plan.mjs';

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

it('reads a controller on the clock, with sticks and triggers at a share', () => {
  expect(padHoldsOf('rt 0-5, LX=-0.6 1-2.5, LY=1 3+0.5, RT=0.4 5-6, RIGHT 7-8')).toEqual([
    { kind: 'button', index: 7, value: 1, from: 0, to: 5 },
    { kind: 'axis', index: 0, value: -0.6, from: 1, to: 2.5 },
    // Up is below 0 for the browser.
    { kind: 'axis', index: 1, value: -1, from: 3, to: 3.5 },
    { kind: 'button', index: 7, value: 0.4, from: 5, to: 6 },
    { kind: 'button', index: 15, value: 1, from: 7, to: 8 },
  ]);
  for (const wrong of [
    'Z 0-1',
    'LX 0-1',
    'LX=2 0-1',
    'LX= 0-1',
    'A=0.5 0-1',
    'RT=-1 0-1',
    'LY=up 0-1',
  ])
    expect(() => padHoldsOf(wrong)).toThrow('Not on a controller');
  expect(() => padHoldsOf('LX=1 0-2, LX=-1 1-3')).toThrow('held twice');
});

it('moves a stick straight from one place to the next, and lets it go at the end', () => {
  const pad = padHoldsOf('LX=0.5 1-2, LX=1 2-3');
  const events = eventsOf({ holds: [], pad, shots: [], every: 9, end: 4, frame: 0.1 });
  const stick = 0;
  const places = [0];
  for (const { pad: changes = [] } of events)
    for (const { index, value } of changes) if (index === stick) places.push(value);
  expect(events.map(({ frame }) => frame)).toEqual([10, 20, 30, 40]);
  expect(places).toEqual([0, 0.5, 0, 1, 0]);
});
