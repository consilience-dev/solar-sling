import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';

import { type Hold, holdable, isStarAhead, STAR_HOLD } from '../map/index';

const DT = 1 / 120;
const star = { x: 0, y: 0, z: 2000, radius: 240 };
/** A star in a whirlpool that lies level, with nothing else about. */
const leg: momentum.FlightLeg = {
  ...momentum.makeLeg(3),
  ...{ wisps: [], orbs: [], rocks: [{ ...star, vx: 0, vy: 0, vz: 0 }] },
  gates: [{ ...star, light: { at: 600, rate: 0.03 } }],
  mist: [
    {
      ...{ drag: 0, pull: 0, fuel: 0, edge: 10 },
      disc: {
        ...{ x: star.x, y: star.y, z: star.z, normal: [0, 1, 0] },
        ...{ inner: 290, outer: 700, half: 60, rounds: [{ at: 300, round: 0, inward: 0 }] },
      },
    },
  ],
};

interface Beside {
  speed: number;
  /** From the middle of the star to the way, cu, and so far short of the star. */
  aside: number;
  short?: number;
  high?: number;
  field?: number;
  charge?: number;
}
function beside({ speed, aside, short = 0, high = 0, field, charge = 0.5 }: Beside) {
  const tuning: momentum.FlightTuning = { ...momentum.FLIGHT_TUNING, ...STAR_HOLD };
  if (field !== undefined) tuning.starField = field;
  const s = momentum.createFlight(leg, 0.8, tuning);
  Object.assign(s, { x: aside, y: high, z: star.z - short, vx: 0, vy: 0, vz: speed, charge });
  return s;
}
const farOf = (s: momentum.Flight) =>
  Math.hypot(s.x - star.x, s.y - star.y, s.z - star.z) - star.radius;
const speedOf = (s: momentum.Flight) => Math.hypot(s.vx, s.vy, s.vz);
/** Holds for so long, with a step before it for the press to be a fresh one, and gives every hold on the way. */
function held(
  s: momentum.Flight,
  seconds: number,
  more: Partial<momentum.FlightInput> = {},
): Hold[] {
  const holds: Hold[] = [];
  momentum.stepFlight(s, momentum.idle(), DT);
  for (let i = 0; i < seconds / DT && s.outcome === null; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), sling: true, ...more }, DT);
    if (s.hold) holds.push({ ...s.hold });
  }
  return holds;
}

describe('the hold on a star', () => {
  it('is not there in the race', () => {
    // Not even as a setting at 0: the recorded flights name every setting that there is.
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('starField');
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('starPrice');
    const s = beside({ speed: 500, aside: 340, field: 0 });
    expect(holdable(s)).toBe(false);
    held(s, 0.2);
    expect(s.hold).toBeNull();
    expect(s.sling).not.toBeNull();
  });

  it('leads a ship round at 500 cu/s, and does not change its speed by itself', () => {
    const s = beside({ speed: 500, aside: 340 });
    const free = beside({ speed: 500, aside: 340, field: 0 });
    held(s, 1.5);
    expect(s.hold).not.toBeNull();
    expect(s.vz).toBeLessThan(0);
    expect(Math.abs(farOf(s) - 100)).toBeLessThan(6);
    // Without gas that drags, nothing else takes or gives speed on a circle.
    for (let i = 0; i < 1.5 / DT; i++) momentum.stepFlight(free, momentum.idle(), DT);
    expect(Math.abs(speedOf(s) - 500)).toBeLessThan(6);
    expect(s.fuel).toBeGreaterThanOrEqual(free.fuel - 1);
  });

  it('is held low down only as fast as the line allows: the depth rule', () => {
    const slides = (speed: number): number => {
      const s = beside({ speed, aside: 270 });
      held(s, 0.7);
      return farOf(s);
    };
    expect(slides(500)).toBeLessThan(33);
    expect(slides(600)).toBeGreaterThan(45);
  });

  it('takes a ship that flies at the star to its side, straight and early enough', () => {
    const s = beside({ speed: 500, aside: 120, short: 660 });
    held(s, 2);
    expect(s.hits).toBe(0);
    expect(s.hold).not.toBeNull();
    // One that would have passed goes straight on until it gets there.
    const past = beside({ speed: 500, aside: 340, short: 500 });
    const holds = held(past, 0.5);
    expect(holds.at(-1)!.isComing).toBe(true);
    expect(Math.abs(past.x - 340)).toBeLessThan(5);
  });

  it('moves its circle in and out with the stick', () => {
    const after = (pitch: number): number => {
      const s = beside({ speed: 400, aside: 340 });
      held(s, 0.8, { pitch });
      return farOf(s);
    };
    expect(after(1)).toBeGreaterThan(after(0) + 40);
    expect(after(-1)).toBeLessThan(after(0) - 40);
  });

  it('is not to be had over the poles, nor far out', () => {
    expect(holdable(beside({ speed: 500, aside: 340 }))).toBe(true);
    expect(holdable(beside({ speed: 500, aside: 280, high: 220 }))).toBe(false);
    expect(holdable(beside({ speed: 500, aside: 760 }))).toBe(false);
  });

  it('takes charge, more of it for more force in a weaker field, and lets go without any', () => {
    const cost = (speed: number, aside: number): number =>
      held(beside({ speed, aside }), 0.3).at(-1)!.cost;
    expect(cost(500, 340)).toBeGreaterThan(1.8 * cost(400, 340));
    // Farther out there is less to turn against, but the field is weaker by more.
    expect(cost(400, 500)).toBeGreaterThan(cost(400, 300));
    const dry = beside({ speed: 500, aside: 540, charge: 0.001 });
    Object.assign(dry.leg, { gates: [{ ...star, light: { at: 600, rate: 0 } }] });
    held(dry, 0.5);
    expect(dry.hold).toBeNull();
    expect(dry.charge).toBe(0);
  });

  it('is one throw for one press, and leaves the velocity as it is when it is let go', () => {
    const s = beside({ speed: 500, aside: 340 });
    held(s, 0.5);
    const before = speedOf(s);
    momentum.stepFlight(s, momentum.idle(), DT);
    expect(s.hold).toBeNull();
    expect(Math.abs(speedOf(s) - before)).toBeLessThan(3);
    // With the button still down after a dodge has ended it, nothing is thrown again.
    const kept = beside({ speed: 500, aside: 340 });
    held(kept, 0.3);
    held(kept, DT, { dodge: true });
    momentum.stepFlight(kept, { ...momentum.idle(), sling: true, dodge: true }, DT);
    for (let i = 0; i < 20; i++) momentum.stepFlight(kept, { ...momentum.idle(), sling: true }, DT);
    expect(kept.slings).toBeLessThanOrEqual(2);
  });

  it('is told while the star is ahead and the gate is still shut', () => {
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: 300 }))).toBe(true);
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: -300 }))).toBe(false);
    expect(isStarAhead(beside({ speed: 500, aside: 340, short: 300, charge: 1 }))).toBe(false);
  });
});
