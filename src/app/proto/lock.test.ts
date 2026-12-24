import { describe, expect, it } from 'vitest';
import { GATE, RingLock } from './lock';

const ring = (x: number, z: number) => ({ x, y: 0, z, radius: 60 });
const course = {
  gates: [ring(0, 500), ring(200, 1200), ring(0, 1900)],
  destination: { ...ring(0, 2600), name: 'Vega Vista' },
};

const ship = (
  z: number,
  vz = 160,
  over: { taken?: number[]; nose?: number; returns?: number } = {},
) => ({
  ...{ t: 0, x: 0, y: 0, z, vx: 0, vy: 0, vz },
  nose: [0, 0, over.nose ?? Math.sign(vz)] as [number, number, number],
  gateTaken: Uint8Array.from([0, 1, 2], (i) => (over.taken?.includes(i) ? 1 : 0)),
  returns: over.returns ?? 0,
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

  it('is on the next ring after going back, and tells of a miss there once more', () => {
    const lock = new RingLock(course);
    lock.follow(ship(510, 160, { taken: [0] }));
    lock.follow(ship(1500, 160, { taken: [0] }));
    lock.press(ship(1500, 160, { taken: [0] }));
    lock.press(ship(1500, 160, { taken: [0] }));
    expect(lock).toMatchObject({ index: 2, isFree: false });
    expect(lock.misses).toHaveLength(1);
    lock.follow(ship(500, 160, { taken: [0], returns: 1 }));
    expect(lock.index).toBe(1);
    lock.follow(ship(1500, 160, { taken: [0], returns: 1 }));
    expect(lock.misses.map(({ ring }) => ring)).toEqual([2, 2]);
    lock.follow(ship(500, 160, { taken: [0], returns: 2 }));
    lock.follow(ship(1210, 160, { taken: [0, 1], returns: 2 }));
    expect(lock).toMatchObject({ index: 2, goneBackFor: 0 });
  });

  it('stays on a ring that was missed until the camera was freed and locked again', () => {
    const lock = new RingLock(course);
    lock.follow(ship(700));
    lock.follow(ship(1210, 160, { taken: [1] }));
    expect(lock.index).toBe(0);
    lock.press(ship(1210, 160, { taken: [1] }));
    expect(lock).toMatchObject({ index: 0, isFree: true });
    lock.press(ship(1210, 160, { taken: [1] }));
    expect(lock).toMatchObject({ index: 2, isFree: false });
  });

  it('locks the missed ring when the ship has turned back, or when a hanging ship points at it', () => {
    const locked = (s: ReturnType<typeof ship>) => {
      const lock = new RingLock(course);
      lock.isFree = true;
      lock.press(s);
      return lock.index;
    };
    expect(locked(ship(700))).toBe(1);
    expect(locked(ship(700, -50))).toBe(0);
    expect(locked(ship(700, 5, { nose: 1 }))).toBe(1);
    expect(locked(ship(700, 5, { nose: -1 }))).toBe(0);
  });

  it('notes each missed ring once, with the camera in use', () => {
    const lock = new RingLock(course);
    lock.follow(ship(700));
    lock.isFree = true;
    lock.follow(ship(710));
    lock.follow(ship(1450));
    expect(lock.misses).toEqual([
      { ring: 1, camera: 'ring' },
      { ring: 2, camera: 'free' },
    ]);
    lock.reset(course);
    expect(lock.misses).toEqual([]);
  });

  it('never moves on to an extra ring by itself, nor counts it as missed, but Y can lock it', () => {
    const extra = { ...course, gates: [ring(0, 500), { ...ring(0, 700), isBonus: true }] };
    const lock = new RingLock(extra);
    lock.follow(ship(510, 160, { taken: [0] }));
    expect(lock.index).toBe(GATE);
    lock.follow(ship(900, 160, { taken: [0] }));
    expect(lock.misses).toEqual([]);
    lock.isFree = true;
    lock.press(ship(510, 160, { taken: [0] }));
    expect(lock.index).toBe(1);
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

  it('knows where a star that moves is now, when the camera is locked again', () => {
    // At first it is far ahead of the ring. After ten seconds it has come back to 300 from the ship.
    const star = { ...ring(0, 2000), light: { at: 300, rate: 1 }, lamp: 0 };
    const lamp = { x: 0, y: 0, z: 2000, radius: 60, light: star.light };
    const track = { every: 10, places: [0, 0, 0, 0, 0, -1700] };
    const lock = new RingLock({
      gates: [ring(0, 500), star],
      destination: course.destination,
      lamps: [{ ...lamp, track }],
    });
    const lockedAt = (t: number) => {
      lock.isFree = true;
      lock.press({ ...ship(0), t });
      return lock.index;
    };
    expect([lockedAt(0), lockedAt(10)]).toEqual([0, 1]);
  });
});
