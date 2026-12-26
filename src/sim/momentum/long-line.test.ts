import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';

const DT = 1 / 120;
const star = { x: 0, y: 0, z: 0, radius: 60, vx: 0, vy: 0, vz: 0, shove: 200 };

/** A ship that flies along z with its nose to x, in open space, as the test throws its line. */
function flying(speed: number, slingLong: boolean, rocks: momentum.FlightLeg['rocks'] = []) {
  const leg = { ...momentum.makeLeg(3), wisps: [], orbs: [], mist: [], rocks };
  const tuning: momentum.FlightTuning = { ...momentum.FLIGHT_TUNING, slingGrip: 20 };
  if (slingLong) tuning.slingLong = true;
  const s = momentum.createFlight(leg, 0.8, tuning);
  Object.assign(s, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: speed });
  s.nose = [1, 0, 0];
  return s;
}
function held(s: momentum.Flight, seconds: number): string[] {
  const told: string[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    momentum.stepFlight(s, { ...momentum.idle(), sling: true }, DT);
    for (const e of s.events) told.push(e.type === 'slingNo' ? `slingNo ${e.why}` : e.type);
  }
  return told;
}
const speedOf = (s: momentum.Flight) => Math.hypot(s.vx, s.vy, s.vz);

describe('a sling that holds at speed by a longer line', () => {
  it('is not there in the race, not even among its settings', () => {
    expect(Object.keys(momentum.FLIGHT_TUNING)).not.toContain('slingLong');
    const s = flying(550, false);
    held(s, DT);
    expect(s.sling).not.toHaveProperty('thrown');
  });

  it('throws 278 cu at 500 cu/s and 400 at 600, and never less than the usual', () => {
    const long = (speed: number): number => {
      const s = flying(speed, true);
      held(s, DT);
      return s.sling!.thrown!;
    };
    expect(long(500)).toBeCloseTo(500 ** 2 / 900, 6);
    expect(long(600)).toBeCloseTo(400, 6);
    expect(long(200)).toBe(momentum.FLIGHT_TUNING.slingReach);
  });

  it('swings a fast ship round without paying out, on a pull no harder than that of the race', () => {
    const s = flying(550, true);
    held(s, 0.95);
    expect(s.sling!.length).toBeLessThan(1.03 * s.sling!.thrown!);
    expect(s.sling!.pull).toBeLessThanOrEqual(1000);
    // A quarter turn, and it costs the share that the gas takes.
    expect(Math.abs(Math.atan2(s.vx, s.vz) - Math.PI / 2)).toBeLessThan(0.3);
    expect(speedOf(s)).toBeGreaterThan(500);
    expect(speedOf(s)).toBeLessThan(549);
    // The short line of the race loses far more of it.
    const short = flying(550, false);
    held(short, 0.95);
    expect(speedOf(short)).toBeLessThan(speedOf(s) - 50);
  });

  it('is as long on a stronger line, and pulls no harder', () => {
    const s = flying(550, true);
    s.tuning.slingPull = 2100;
    held(s, 0.95);
    expect(s.sling!.thrown).toBeCloseTo(550 ** 2 / 900, 6);
    expect(s.sling!.pull).toBeLessThan(1000);
  });

  it('is not thrown through a star, once for each press', () => {
    const through = flying(550, true, [{ ...star, x: 200, z: 30 }]);
    expect(held(through, 0.1)).toEqual(['slingNo star']);
    expect(through.sling).toBeNull();
    // Beyond the end of the line, or behind the ship, it is not in the way.
    for (const x of [400, -200]) {
      const past = flying(550, true, [{ ...star, x }]);
      held(past, DT);
      expect(past.sling).not.toBeNull();
    }
  });
});
