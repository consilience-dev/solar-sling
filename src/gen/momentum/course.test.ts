import { describe, expect, it } from 'vitest';
import { DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeCourse } from './index';

const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);
/** The ship as it is with its keel folded for good. The page offers both, and this course has to work for both. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
const ENTRY_W = 0.8;
/** Nobody is watched for longer than this, s. */
const LONG = 120;
/** A hundred flights take a few seconds on a busy machine. */
const SLOW = 60_000;

const flyAll = (createPilot: () => momentum.Pilot, density: number) =>
  SEEDS.map((seed) => {
    const s = momentum.createFlight(makeCourse(seed, density), ENTRY_W, {
      ...FREE,
    });
    const pilot = createPilot();
    while (s.outcome === null && s.seconds < LONG) momentum.stepFlight(s, pilot(s), DT);
    return s;
  });
const shareHit = (flights: momentum.Flight[]) =>
  flights.filter((s) => s.hits > 0).length / flights.length;

describe('makeCourse', () => {
  it('is pure, and every seed and density gives another course', () => {
    expect(makeCourse(7)).toEqual(makeCourse(7, 1));
    expect(makeCourse(7)).not.toEqual(makeCourse(8));
    expect(makeCourse(7, 2).rocks.length).toBeGreaterThan(1.6 * makeCourse(7).rocks.length);
  });

  it('keeps gates and pickups where they are when the density changes', () => {
    for (const seed of SEEDS) {
      const [thin, thick] = [makeCourse(seed, 0.5), makeCourse(seed, 2)];
      expect(thin.gates).toEqual(thick.gates);
      expect(thin.wisps).toEqual(thick.wisps);
      expect(thin.orbs).toEqual(thick.orbs);
    }
  });

  it('has three gates that take turns, and nothing solid in the first stretch', () => {
    for (const seed of SEEDS) {
      const { gates, rocks, wisps, orbs } = makeCourse(seed, 2);
      expect(gates.map((g) => g.z)).toEqual([900, 2700, 4700]);
      expect(gates.map((g) => g.radius)).toEqual([70, 55, 45]);
      expect(gates[0]!.x * gates[1]!.x).toBeLessThan(0);
      expect(gates[0]!.x * gates[2]!.x).toBeGreaterThan(0);
      expect(gates[1]!.y).toBeLessThan(gates[2]!.y);
      expect(orbs).toHaveLength(2);
      expect(Math.min(...rocks.map((r) => r.z - r.radius))).toBeGreaterThan(1100);
      for (const orb of [...wisps, ...orbs]) {
        for (const r of rocks.filter(({ vx, vy }) => vx === 0 && vy === 0)) {
          const gap = Math.hypot(r.x - orb.x, r.y - orb.y, r.z - orb.z) - r.radius;
          expect(gap).toBeGreaterThan(SHIP_RADIUS_CU);
        }
      }
    }
  });

  it('is dangerous to the careless', { timeout: SLOW }, () => {
    const casual = shareHit(flyAll(momentum.casualPilot, 1));
    const straight = shareHit(flyAll(momentum.straightPilot, 1));
    console.log(`hit: casual ${casual}, straight ${straight}`);
    expect(casual).toBeGreaterThan(0.35);
    expect(casual).toBeLessThan(0.65);
    expect(straight).toBeGreaterThanOrEqual(0.8);
  });

  it('has every line cross both belts: wherever a ship is, rocks are near it', () => {
    let met = 0;
    let lines = 0;
    for (const seed of SEEDS) {
      const { rocks } = makeCourse(seed);
      for (const [from, to] of [
        [1300, 1900],
        [3000, 3650],
      ] as const) {
        const belt = rocks.filter((r) => r.z > from && r.z < to && r.vx === 0 && r.vy === 0);
        for (let x = -450; x <= 450; x += 150) {
          for (let y = -450; y <= 450; y += 150) {
            if (Math.hypot(x, y) > 500) continue;
            lines += 1;
            if (belt.some((r) => Math.hypot(r.x - x, r.y - y) - r.radius < 100)) met += 1;
          }
        }
      }
    }
    expect(met / lines).toBeGreaterThan(0.95);
  });

  it('leaves a ship in empty space only for a few seconds at a time', { timeout: SLOW }, () => {
    const longest = SEEDS.map((seed) => {
      const s = momentum.createFlight(makeCourse(seed), ENTRY_W, { ...FREE });
      const pilot = momentum.casualPilot();
      let [alone, most] = [0, 0];
      while (s.outcome === null && s.seconds < LONG) {
        momentum.stepFlight(s, pilot(s), DT);
        const isNear = s.leg.rocks.some(
          (r) =>
            Math.hypot(r.x + r.vx * s.t - s.x, r.y + r.vy * s.t - s.y, r.z - s.z) < r.radius + 100,
        );
        // Before the first belt there is nothing on purpose.
        alone = isNear || s.z < 1300 ? 0 : alone + DT;
        most = Math.max(most, alone);
      }
      return most;
    }).sort((a, b) => a - b);
    console.log(`longest empty stretch: median ${longest[50]!.toFixed(1)} s`);
    expect(longest[50]).toBeLessThan(6);
  });

  it('gives the first gate to a ship that only coasts, off centre', () => {
    for (const seed of SEEDS) {
      const gate = makeCourse(seed).gates[0]!;
      const off = Math.hypot(gate.x, gate.y);
      expect(off).toBeGreaterThan(35);
      expect(off).toBeLessThan(gate.radius - 15);
    }
  });

  it.each([0.5, 1, 2])(
    'is fair at density %f: the careful pilot gets through all gates unhurt',
    {
      timeout: SLOW,
    },
    (density) => {
      for (const s of flyAll(momentum.carefulPilot, density)) {
        expect(s.hits, `seed ${s.leg.seed}`).toBe(0);
        expect(s.outcome, `seed ${s.leg.seed}`).toBe('arrived');
        expect(s.gates, `seed ${s.leg.seed}`).toBe(3);
      }
    },
  );
});
