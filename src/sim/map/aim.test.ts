import { describe, expect, it } from 'vitest';
import { ringAim } from './aim';

const HULL = 2;
const ring = { x: 0, y: 0, z: 0, radius: 60 };
const ship = (z: number, x: number, vz: number, vx = 0) =>
  ({ x, y: 0, z, vx, vy: 0, vz, tuning: { radius: HULL } }) as Parameters<typeof ringAim>[0];
/** The places of a straight way from there, one each second, to the horizon or to where it ended. */
const straight = (s: ReturnType<typeof ship>, end = 5, horizon = 5) => ({
  places: Array.from({ length: end + 1 }, (_, i) => ({
    ...{ x: s.x + s.vx * i, y: s.y, z: s.z + s.vz * i },
    seconds: i,
  })),
  horizon,
});

describe('the aim on a ring', () => {
  it('is where the way crosses the plane, and when', () => {
    const s = ship(-500, 0, 200, 20);
    const aim = ringAim(s, ring, straight(s));
    expect(aim).toMatchObject({ y: 0, isThrough: true });
    expect(aim!.x).toBeCloseTo(50, 9);
    expect(aim!.z).toBeCloseTo(0, 9);
    expect(aim!.seconds).toBeCloseTo(2.5, 9);
    expect(aim!.aside).toBeCloseTo(50, 9);
  });

  it('asks for room for the whole hull', () => {
    const at = (x: number) => ringAim(ship(-500, x, 200), ring, straight(ship(-500, x, 200)));
    expect(at(60 - HULL)?.isThrough).toBe(true);
    expect(at(60 - HULL + 0.1)?.isThrough).toBe(false);
  });

  it('works on a ring that faces another way', () => {
    const s = ship(0, -300, 0, 100);
    const facing = { ...ring, normal: [1, 0, 0] as const };
    expect(ringAim(s, facing as typeof ring, straight(s))).toMatchObject({ seconds: 3, aside: 0 });
  });

  it('is told of a little beyond the way that was flown, but not past where that way was cut short', () => {
    const s = ship(-1200, 0, 200);
    expect(ringAim(s, ring, straight(s))?.seconds).toBeCloseTo(6, 9);
    expect(ringAim(s, ring, straight(s, 4))).toBeNull();
    expect(ringAim(ship(-1700, 0, 200), ring, straight(ship(-1700, 0, 200)))).toBeNull();
  });

  it('is not told of a ring behind the ship, or while no way is known', () => {
    const s = ship(100, 0, 200);
    expect(ringAim(s, ring, straight(s))).toBeNull();
    expect(ringAim(ship(-100, 0, 200), ring, { places: [], horizon: 5 })).toBeNull();
  });

  it('answers at once to what the pilot has done since the way was worked out', () => {
    const way = straight(ship(-500, 0, 200));
    // Half a second later the ship is 5 cu aside of that way and moves 10 cu/s to that side.
    const aim = ringAim(ship(-400, 5, 200, 10), ring, way, 0.5);
    expect(aim!.x).toBeCloseTo(25, 9);
    expect(aim!.seconds).toBeCloseTo(2, 9);
  });
});
