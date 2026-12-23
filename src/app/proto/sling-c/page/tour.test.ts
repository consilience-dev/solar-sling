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
  expect(stopsOf(0)).toEqual(['ship', 'world', 'gate', 'number']);
  expect(stopsOf(1)).toEqual(['hull', 'wall', 'rocks']);
  expect(stopsOf(2)).toEqual(['drops', 'fuelArc']);
  expect(stopsOf(3)).toEqual(['orb', 'boostArc']);
  expect(stopsOf(4)).toEqual([]);
});

it('says each in a few words', () => {
  for (const { text } of makeTour(() => keys)) {
    const words = (text as () => string)().split(' ').length;
    expect(words).toBeLessThanOrEqual(7);
  }
});
