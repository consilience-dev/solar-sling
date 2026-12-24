import { expect, it } from 'vitest';
import { type Spot, steady, told } from './costs';

it('tells what each part costs, and the same places after the flight', () => {
  const cost = (frame: number) => ({ frame, own: 2.04 });
  const early: Spot[] = [
    { name: 'dust', half: cost(9.5), full: cost(21.4), parts: { dust: 4.26, stones: -0.3 } },
    { name: 'orbit', half: cost(4), full: cost(8), parts: {} },
  ];
  const late: Spot[] = [{ name: 'dust', half: cost(12), full: cost(27), parts: {} }];
  expect(told(early, late)).toEqual([
    'Cost at dust: 9.5 ms at 50% sharp, 21 at 100%, processor 2.0; dust 4.3, stones 0.0',
    'Cost at orbit: 4.0 ms at 50% sharp, 8.0 at 100%, processor 2.0',
    'Same after the flight: dust 12 and 27 ms',
  ]);
});

it('chooses the sharpness that the dearest place can hold', () => {
  const spot = (half: number, full: number): Spot => ({
    ...{ name: 'x', parts: {} },
    ...{ half: { frame: half, own: 1 }, full: { frame: full, own: 1 } },
  });
  // 4 ms and 20 more for all dots: 12.5 ms are there at 65%.
  expect(steady([spot(9, 24), spot(2, 5)], 0.4)).toBeCloseTo(0.652, 3);
  expect(steady([spot(2, 5)], 0.4)).toBe(1);
  expect(steady([spot(30, 60)], 0.4)).toBe(0.4);
});
