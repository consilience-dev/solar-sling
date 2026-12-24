import { expect, it } from 'vitest';
import type { momentum } from '@/sim';
import { CarriedOff } from './carried';
import { type ScreenPoint, slideOffPlate } from './hud';

const star = { x: 0, y: 0, z: 1000, radius: 240, light: { at: 300, rate: 1 } };
const system = { gates: [star] } as unknown as Pick<momentum.FlightLeg, 'gates'>;
const rings = { gates: [{ ...star, light: undefined }] } as unknown as typeof system;
const ship = (vx: number, flow: number) => ({
  ...{ x: 400, y: 0, z: 1000, vx, vy: 0, vz: 100 },
  gas: [flow, 0, 0] as [number, number, number],
});

it('sees when a stream carries the ship away from the star, and until it is slow again', () => {
  const carried = new CarriedOff();
  const at = (vx: number, flow: number, dt = 0.1) => carried.update(system, ship(vx, flow), dt);
  // By its own engine, in the slow gas round the star, too slowly, or toward the star.
  for (const [vx, flow] of [
    [400, 0],
    [400, 170],
    [250, 600],
    [-400, 600],
  ] as const) {
    carried.reset();
    expect(at(vx, flow)).toBe(false);
  }
  // One that has only brushed the stream is still thrown by it, and one that left it long ago is not.
  expect(at(400, 0)).toBe(true);
  carried.reset();
  at(100, 600);
  at(100, 0, 4);
  expect(at(400, 0)).toBe(false);
  // It goes on past the end of the stream.
  expect([at(400, 600), at(250, 0, 9), at(150, 0)]).toEqual([true, true, false]);
  at(400, 600);
  expect(carried.update(rings, ship(400, 600), 0.1)).toBe(false);
});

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
