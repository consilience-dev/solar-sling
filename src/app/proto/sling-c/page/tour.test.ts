import { expect, it } from 'vitest';
import { makeTour, stopsOf } from './tour';

const keys = {
  hold: 'Space',
  boost: 'Shift',
  steer: 'A and D',
  skip: 'T',
  next: 'any key',
  choose: 'F',
};

it('names four things at home and only what is new after it', () => {
  const stops = [0, 1, 2, 3].map((system) => stopsOf(system, false));
  expect(stops).toEqual([
    ['ship', 'world', 'gate', 'number'],
    ['hull', 'wall', 'rocks'],
    ['orb', 'boostArc'],
    [],
  ]);
});

it('brings fuel at home and boost later for a player with the engine', () => {
  const stops = [0, 1, 2, 3].map((system) => stopsOf(system, true));
  expect(stops[0]).toEqual(['ship', 'world', 'gate', 'number', 'fuelArc']);
  expect(stops.slice(2)).toEqual([['drops'], ['orb', 'boostArc']]);
});

it('says each in a few words', () => {
  for (const { text } of makeTour(() => keys)) {
    const words = (text as () => string)().split(' ').length;
    expect(words).toBeLessThanOrEqual(7);
  }
});
