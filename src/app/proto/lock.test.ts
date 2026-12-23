import { describe, expect, it } from 'vitest';
import { GATE, RingLock } from './lock';

const ring = (x: number, z: number) => ({ x, y: 0, z, radius: 60 });
const course = {
  gates: [ring(0, 500), ring(200, 1200), ring(0, 1900)],
  destination: { ...ring(0, 2600), name: 'Vega Vista' },
};

const ship = (z: number, vz = 160, over: { taken?: number[]; nose?: number } = {}) => ({
  ...{ x: 0, y: 0, z, vx: 0, vy: 0, vz },
  nose: [0, 0, over.nose ?? Math.sign(vz)] as [number, number, number],
  gateTaken: Uint8Array.from([0, 1, 2], (i) => (over.taken?.includes(i) ? 1 : 0)),
});

describe('ring lock', () => {
  it('starts on the first ring and moves on when it is taken, to the gate at last', () => {
    const lock = new RingLock(course);
    expect(lock.index).toBe(0);
    lock.follow(ship(510, 160, { taken: [0] }));
    expect(lock.index).toBe(1);
    lock.follow(ship(1910, 160, { taken: [0, 1, 2] }));
    expect(lock.index).toBe(GATE);
  });

  it('stays on a ring that was missed, and one press then locks the ring ahead', () => {
    const lock = new RingLock(course);
    lock.follow(ship(700));
    expect(lock.index).toBe(0);
    lock.press(ship(700));
    expect(lock).toMatchObject({ index: 1, isFree: false });
  });

  it('locks the missed ring again once the ship has turned back', () => {
    const lock = new RingLock(course);
    lock.press(ship(700));
    lock.press(ship(700, -50));
    expect(lock).toMatchObject({ index: 0, isFree: false });
    // Hanging in a stall, the nose says which way is ahead.
    lock.press(ship(700, 5, { nose: 1 }));
    expect(lock).toMatchObject({ index: 1, isFree: false });
    lock.press(ship(700, 5, { nose: -1 }));
    expect(lock).toMatchObject({ index: 0, isFree: false });
  });

  it('frees the camera while the locked ring is ahead, and picks the ring ahead on the way back', () => {
    const lock = new RingLock(course);
    lock.press(ship(0));
    expect(lock).toMatchObject({ index: 0, isFree: true });
    lock.press(ship(1300, 160, { taken: [0] }));
    expect(lock).toMatchObject({ index: 2, isFree: false });
  });

  it('counts the gate as a ring, and takes the nearest of all when nothing is ahead', () => {
    const lock = new RingLock(course);
    lock.isFree = true;
    lock.press(ship(2000));
    expect(lock.index).toBe(GATE);
    lock.isFree = true;
    lock.press(ship(2700));
    expect(lock.index).toBe(GATE);
    lock.isFree = true;
    lock.press(ship(-100, -160));
    expect(lock.index).toBe(0);
  });

  it('changes the camera at every press under the plain rule', () => {
    const lock = new RingLock(course);
    lock.press(ship(700), true);
    expect(lock).toMatchObject({ index: 0, isFree: true });
    lock.press(ship(700), true);
    expect(lock).toMatchObject({ index: 1, isFree: false });
  });

  it('counts a ring that was gone back for, and not one that was taken on the way', () => {
    const lock = new RingLock(course);
    lock.follow(ship(400));
    // Off centre and slanting away, the ring's middle is a little behind just before the ring is taken.
    lock.follow({ ...ship(498), x: 40, vx: 40 });
    lock.follow(ship(510, 160, { taken: [0] }));
    expect(lock.goneBackFor).toBe(0);
    lock.follow(ship(1400, 160, { taken: [0] }));
    lock.follow(ship(1190, -160, { taken: [0, 1] }));
    expect(lock.goneBackFor).toBe(1);
  });
});
