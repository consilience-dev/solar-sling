import { describe, expect, it } from 'vitest';
import { fetchAllMaps } from '@/pieces/test-kit';
import { momentum } from '@/sim';
import { Ahead, approachTo, isOnWay, takenOn, wayAhead } from './approach';
import { courseFor } from './courses';

await fetchAllMaps();

/** What the engine alone can do, and where a drift leads, is asked of a ship whose keel is folded. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
/** A course without gas, which would slow a drift. */
const CLEAR = 6;
const ring = { x: 0, y: 0, z: 0, radius: 60 };

const isTooLate = (...of: Parameters<typeof approachTo>): boolean => approachTo(...of) === 'fast';

/** A ship so far in front of the ring and aside of it, flying along z. */
function ship(z: number, x: number, vz: number, vx = 0) {
  const s = momentum.createFlight({ ...courseFor(CLEAR, 1), rocks: [] }, 0.8, { ...FREE });
  return Object.assign(s, { x, y: 0, z: -z, vx, vy: 0, vz });
}

describe('too late for the engine', () => {
  it('is not said while the ship is on its way through, or far off, or could still make it', () => {
    expect(isTooLate(ship(400, 0, 200), ring)).toBe(false);
    expect(isTooLate(ship(2000, 150, 200), ring)).toBe(false);
    expect(isTooLate(ship(400, 100, 160), ring)).toBe(false);
  });

  it('is said when the same miss comes too fast or too near', () => {
    expect(isTooLate(ship(400, 100, 400), ring)).toBe(true);
    expect(isTooLate(ship(120, 100, 160), ring)).toBe(true);
    // A quarter of the thrust is enough for less.
    expect(isTooLate(ship(300, 100, 160), ring)).toBe(false);
    expect(isTooLate(Object.assign(ship(300, 100, 160), { isDry: true }), ring)).toBe(true);
  });

  it('says whether the drift goes through, a turn still can, or neither', () => {
    expect(approachTo(ship(400, 0, 200), ring)).toBe('line');
    expect(approachTo(ship(400, 100, 160), ring)).toBe('steer');
    expect(approachTo(ship(400, 100, 400), ring)).toBe('fast');
    expect(approachTo(ship(-100, 100, 400), ring)).toBeNull();
  });

  it('knows a ship that is on its way to the ring, however wide, from one that flies away or hangs still', () => {
    expect(isOnWay(ship(400, 100, 400), ring)).toBe(true);
    expect(isOnWay(ship(-100, 100, 400), ring)).toBe(false);
    expect(isOnWay(ship(400, 0, 10), ring)).toBe(false);
  });

  it('knows that the keel turns the ship harder than its engine, also on an empty tank', () => {
    const s = Object.assign(ship(400, 100, 400), { isDry: true });
    s.tuning.keelBite = 300;
    expect(approachTo(s, ring)).toBe('steer');
    expect(approachTo(Object.assign(s, { vz: 900 }), ring)).toBe('fast');
  });

  it('is not said of a ring behind, one beside the way, or to a ship that hangs still', () => {
    expect(isTooLate(ship(-100, 100, 400), ring)).toBe(false);
    expect(isTooLate(ship(100, 400, 300), ring)).toBe(false);
    expect(isTooLate(ship(100, 80, 10), ring)).toBe(false);
  });

  it('knows a ring that faces another way', () => {
    const across = { ...ring, normal: [1, 0, 0] as momentum.Dir };
    const s = Object.assign(ship(0, -200, 0, 400), { z: 90 });
    expect(isTooLate(s, across)).toBe(true);
    expect(isTooLate(Object.assign(s, { z: 20 }), across)).toBe(false);
  });

  it('is right about it: full thrust sideways from then on does miss, and from a moment before does not', () => {
    const passes = (z: number): boolean => {
      const s = ship(z, 100, 300);
      s.nose = [-1, 0, 0];
      s.up = [0, 1, 0];
      s.right = [0, 0, 1];
      const push = { ...momentum.idle(), thrust: true };
      // The nose is already round, so the time to turn it is flown first.
      for (let t = 0; t < 0.45 * 120; t++) momentum.stepFlight(s, momentum.idle(), 1 / 120);
      while (s.z < 0) momentum.stepFlight(s, push, 1 / 120);
      return Math.abs(s.x) < 60;
    };
    let z = 900;
    while (!isTooLate(ship(z, 100, 300), ring)) z -= 30;
    z += 30;
    while (!isTooLate(ship(z, 100, 300), ring)) z -= 1;
    expect(passes(z - 15)).toBe(false);
    expect(passes(z + 25)).toBe(true);
  });

  it('says on the sling when to let go, at once, and never that it is too fast', () => {
    const s = ship(400, 100, 400);
    const sling = { x: 0, y: 0, z: -400, pull: 900, length: 100, gas: [0, 0, 0] as momentum.Dir };
    const ahead = new Ahead();
    Object.assign(s, { sling });
    ahead.update(s, ring, 1 / 60);
    expect(ahead.approach).toBe('steer');
    // The way has come round and leads through the ring.
    Object.assign(s, { vx: -97, vz: 388 });
    ahead.update(s, ring, 1 / 60);
    expect(ahead.approach).toBe('line');
  });

  it('says the same when the work is spread over frames, and forgets it when nothing flies', () => {
    const s = ship(400, 100, 400);
    const ahead = new Ahead();
    let frames = 0;
    while (ahead.approach === null && frames < 20) {
      ahead.update(s, ring, 1 / 60);
      frames += 1;
    }
    expect(ahead.approach).toBe('fast');
    expect(frames).toBeGreaterThan(4);
    ahead.update(null, ring, 1 / 60);
    expect(ahead.approach).toBeNull();
  });
});

describe('what the drift will take', () => {
  const wisps = [0, 1, 2, 3, 4].map((i) => ({ x: 0, y: 0, z: 200 + i * 60 }));
  const course = (vx: number, vz: number) => {
    const s = momentum.createFlight(
      { ...courseFor(CLEAR, 1), rocks: [], orbs: [], gates: [], wisps },
      0.8,
      { ...FREE },
    );
    return Object.assign(s, { x: 0, y: 0, z: 0, vx, vy: 0, vz });
  };

  it('is the whole row when the ship travels along it, wherever the nose points, and not what was taken', () => {
    const s = course(0, 200);
    s.nose = [1, 0, 0];
    expect(takenOn(wayAhead(s), s).wisps).toEqual([0, 1, 2, 3, 4]);
    s.wispTaken[1] = 1;
    expect(takenOn(wayAhead(s), s).wisps).toEqual([0, 2, 3, 4]);
  });

  it('is only the near ones when the ship slides off the line, and ends after 3 s', () => {
    const slide = course(10, 200);
    expect(takenOn(wayAhead(slide), slide).wisps).toEqual([0, 1]);
    const slow = course(0, 100);
    expect(takenOn(wayAhead(slow), slow).wisps).toEqual([0, 1]);
  });

  it('is right: the model takes the same with hands off', () => {
    const s = courseFor(CLEAR, 1);
    const flight = momentum.createFlight(s, 0.8);
    Object.assign(flight, { z: s.gates[0]!.z - 300, x: s.gates[0]!.x, y: s.gates[0]!.y, vz: 200 });
    const said = takenOn(wayAhead(flight), flight);
    for (let i = 0; i < 360; i++) momentum.stepFlight(flight, momentum.idle(), 1 / 120);
    const taken = (list: ArrayLike<number>) => Array.from(list).flatMap((is, i) => (is ? [i] : []));
    expect(said.gates).toContain(0);
    expect(said.wisps).toEqual(taken(flight.wispTaken));
    expect(said.orbs).toEqual(taken(flight.orbTaken));
    expect(said.gates).toEqual(taken(flight.gateTaken));
  });
});
