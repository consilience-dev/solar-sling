import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { canyonLines, makeCanyon } from './canyon';

const SLOW = 60_000;
const leg = makeCanyon();
const lines = canyonLines();
type Vec = momentum.Dir;
type Flight = momentum.Flight;

/** The ship of the race, as the flight page has it: no keel, and quick to turn. */
const SHIP = {
  ...momentum.FLIGHT_TUNING,
  ...{ startFuel: 100, keelBite: 0, gateW: 0.08 },
  ...{ pitchTorque: 20, yawTorque: 14.7, rollTorque: 59.5 },
  ...{ pitchDamping: 16, yawDamping: 16, rollDamping: 20 },
};
const launch = () => momentum.createFlight(leg, 0.8, SHIP);

const dot = (a: Readonly<Vec>, b: Readonly<Vec>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const speedOf = (s: Flight): number => Math.sqrt(s.vx ** 2 + s.vy ** 2 + s.vz ** 2);

function fly(pilot: momentum.Pilot, seconds = 120) {
  const s = launch();
  while (s.outcome === null && s.seconds < seconds) momentum.stepFlight(s, pilot(s), DT);
  return s;
}
const main = (s: Flight): number => leg.gates.filter((g, i) => !g.isBonus && s.gateTaken[i]).length;
const RINGS = leg.gates.filter(({ isBonus }) => !isBonus).length;

/** Coasts on with the roof held toward `up`, for so long or until `isDone`. */
function coast(
  state: Partial<Flight>,
  up: (s: Flight) => Vec,
  seconds: number,
  isDone = never,
  ahead?: Vec,
) {
  const s = launch();
  Object.assign(s, state);
  const before = speedOf(s);
  while (s.seconds < seconds && !isDone(s)) {
    const roof = up(s);
    const speed = speedOf(s);
    const nose: Vec = ahead ?? [s.vx / speed, s.vy / speed, s.vz / speed];
    const input = {
      ...momentum.idle(),
      pitch: 5 * dot(nose, s.up) - 0.9 * s.pitchRate,
      yaw: 5 * dot(nose, s.right) - 0.9 * s.yawRate,
      roll: 4 * dot(roof, s.right) - 0.5 * s.rollRate,
    };
    momentum.stepFlight(s, input, DT);
  }
  return { s, before, after: speedOf(s) };
}
const never = (_: Flight): boolean => false;

describe('flying the canyon', () => {
  const flights = Object.entries(lines).map(([who, line]) => {
    const s = fly(momentum.linePilot(line));
    return { who, s };
  });

  it('gets every ghost through every ring without a hit', () => {
    for (const { who, s } of flights) {
      console.log(`${who}: ${s.seconds.toFixed(1)} s, ${main(s)} of ${RINGS} rings`);
      expect([who, s.outcome, s.hits]).toEqual([who, 'arrived', 0]);
    }
    for (const { who, s } of flights) expect([who, main(s)]).toEqual([who, RINGS]);
  });

  it('has a faster ghost for whoever has beaten the last one', () => {
    const times = flights.map(({ s }) => s.seconds);
    times.slice(1).forEach((seconds, i) => {
      expect(seconds).toBeLessThan(times[i]! - 1);
    });
    // Par is for a flight a little slower than the slowest.
    expect(leg.par!).toBeGreaterThan(times[0]!);
    expect(leg.par!).toBeLessThan(1.25 * times[0]!);
  });

  it('gets a careful pilot through who knows nothing of the walls', { timeout: SLOW }, () => {
    const s = fly(momentum.carefulPilot({ dodges: false }));
    expect(s.outcome).toBe('arrived');
    expect(s.hits).toBeLessThanOrEqual(3);
  });

  /** Hands off round the first bend on its outer wall, coming in with this speed upward. */
  function ride(rising: number) {
    const at = leg.surfaces.findIndex((s) => (s.bend ?? 0) < -400 && s.y < leg.ground.ledge);
    const wall = leg.surfaces[at]!;
    const radius = -wall.bend!;
    const axis = { x: wall.x + wall.normal[0] * radius, z: wall.z + wall.normal[2] * radius };
    const inward = (s: Flight): Vec => {
      const [x, z] = [axis.x - s.x, axis.z - s.z];
      const far = Math.sqrt(x * x + z * z);
      return [x / far, 0, z / far];
    };
    const start = {
      ...{ x: axis.x - radius + 24, y: -415, z: axis.z + 10, vx: 0, vy: rising, vz: 260 },
      ...{ nose: [0, 0, 1] as Vec, up: [1, 0, 0] as Vec, right: [0, -1, 0] as Vec },
    };
    return { ...coast(start, inward, 8, (s) => s.x > axis.x - 20 || s.hits > 0), at };
  }

  it('lets a ship ride the outer wall round the first bend in an arc, up and down again', () => {
    const { s, before, after, at } = ride(35);
    console.log(`round the first bend: ${before.toFixed(0)} in, ${after.toFixed(0)} out`);
    expect([s.hits, s.bounces]).toEqual([0, 0]);
    expect(s.gliding).toBe(at);
    expect(s.vy).toBeLessThan(0);
    expect(after).toBeGreaterThan(0.75 * before);
  });

  it('drops a ship off the wall that comes in level and does nothing', () => {
    expect(ride(0).s.hits).toBe(1);
  });

  /** Falls from rest in the middle of the canyon, belly down, from so high over the floor. */
  const fall = (height: number) =>
    coast(
      {
        ...{ x: 0, y: leg.ground.floor + 30 + height, z: 900, vx: 0, vy: -0.1, vz: 0 },
        ...{ nose: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0] },
      },
      () => [0, 1, 0],
      8,
      (s) => s.hits > 0,
      [0, 0, 1],
    ).s;

  it('sets a ship down softly from a small height only', () => {
    const near = fall(30);
    expect([near.hits, near.bounces]).toEqual([0, 0]);
    expect(speedOf(near)).toBeLessThan(1);
    expect(fall(100).bounces).toBeGreaterThan(0);
    expect(fall(300).hits).toBe(1);
  });

  it('has walls in the wreck that take a soft landing, bounce a firm one and hurt a hard one', () => {
    const at = leg.surfaces.findIndex((s) => s.look !== 'rock');
    const wall = leg.surfaces[at]!;
    const [n, a] = [wall.normal, wall.along];
    const meet = (closing: number) =>
      coast(
        {
          x: wall.x + n[0] * 45 - a[0] * wall.length * 0.4,
          y: wall.y,
          z: wall.z + n[2] * 45 - a[2] * wall.length * 0.4,
          ...{ vx: a[0] * 180 - n[0] * closing, vy: 0, vz: a[2] * 180 - n[2] * closing },
          ...{ nose: [...a], up: [...n], right: [0, a[0] * n[2] - a[2] * n[0], 0] },
        },
        () => n,
        1.4,
      ).s;
    const [soft, firm, hard] = [meet(32), meet(60), meet(110)];
    expect([soft.glides, soft.bounces, soft.hits]).toEqual([1, 0, 0]);
    expect([firm.glides, firm.bounces, firm.hits]).toEqual([0, 1, 0]);
    expect(hard.hits).toBe(1);
  });

  it('pulls a ship down no faster than its engine can lift it', () => {
    const { s } = coast({ x: 0, y: -100, z: 0, vz: 160 }, () => [0, 1, 0], 2);
    expect(s.vy).toBeLessThan(-1);
    expect(-s.vy / 2).toBeLessThan(0.1 * s.tuning.thrust);
  });
});
