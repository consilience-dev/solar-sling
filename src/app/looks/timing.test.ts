import { expect, test } from 'vitest';
import { lineOf, verdict } from './timing';

test('a look passes only with room left for the rest of the game', () => {
  const found = (drawn: number, light: number) => ({
    name: 'Star',
    bare: 2,
    drawn,
    light,
    page: 1,
    pieces: {},
  });
  expect(verdict(found(9, 5))).toBe('Runs as drawn');
  expect(verdict(found(20, 8))).toBe('Runs when simplified');
  expect(verdict(found(15, 14))).toBe('Just runs, no room left');
  expect(verdict(found(40, 30))).toBe('Too heavy yet');
});

test('the line to copy has every number', () => {
  const star = { name: 'Star', bare: 2, drawn: 9.04, light: 5, page: 1.5, pieces: { flares: 8 } };
  expect(lineOf([star], 9.5, '1920 × 1080', 'M5')).toBe(
    [
      'Look test 2, 1920 × 1080, M5',
      'Star: 9.0 ms as drawn (page 1.5), 5.0 simplified, 2.0 without, no flares 8.0',
      'Star again at the end: 9.5 ms',
    ].join('\n'),
  );
});
