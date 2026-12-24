import { expect, it } from 'vitest';
import { type ScreenPoint, slideOffPlate } from './hud';

it('slides a mark out from under the panels on the left, and leaves the others alone', () => {
  const slid = (x: number, y: number): ScreenPoint => slideOffPlate({ x, y, held: false }, 16 / 9);
  const isUnder = ({ x, y }: ScreenPoint) => x < -476 && (y > 272 || y < -248);
  for (const [x, y] of [
    [-826, 464],
    [-500, 464],
    [-826, 300],
    [-700, 400],
    [-826, -464],
    [-500, -464],
  ] as const) {
    expect(slid(x, y).held).toBe(true);
    expect(isUnder(slid(x, y))).toBe(false);
  }
  expect(slid(-826, 100)).toEqual({ x: -826, y: 100, held: false });
  expect(slid(0, 464)).toEqual({ x: 0, y: 464, held: false });
  expect(slid(826, 464)).toEqual({ x: 826, y: 464, held: false });
});
