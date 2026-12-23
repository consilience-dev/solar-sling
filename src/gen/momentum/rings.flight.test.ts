import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeFirstMap, makeRingMap, type RingMapOptions } from './rings';

/** Dozens of simulated flights take longer than the default limit on a busy machine. */
const SLOW = 120_000;
/** The ship as it is with its keel folded for good. The page offers both, and this course has to work for both. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
const ENTRY_W = 0.8;
const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

const { carefulPilot, casualPilot, firstTimer, idle } = momentum;

function flyOn(leg: momentum.FlightLeg, pilot: momentum.Pilot, seconds = 200) {
  const tuning = { ...FREE, startFuel: 100 };
  const s = momentum.createFlight(leg, ENTRY_W, tuning);
  while (s.outcome === null && s.seconds < seconds) momentum.stepFlight(s, pilot(s), DT);
  return s;
}

const fly = (seed: number, pilot: momentum.Pilot, options?: RingMapOptions, seconds?: number) =>
  flyOn(makeRingMap(seed, options), pilot, seconds);

describe('flying the ring map', () => {
  it('hits a pilot who reacts late and never dodges in about half the flights', {
    timeout: SLOW,
  }, () => {
    const flights = seeds(100).map((seed) => fly(seed, casualPilot()));
    const share = (is: (s: momentum.Flight) => boolean) => flights.filter(is).length / 100;
    const hit = share((s) => s.hits > 0);
    const arrived = share((s) => s.outcome === 'arrived' && s.seconds < 100);
    console.log(`late pilot hit in ${(hit * 100).toFixed(0)}% of flights, arrives in ${arrived}`);
    expect(hit).toBeGreaterThan(0.4);
    expect(hit).toBeLessThan(0.65);
    expect(arrived).toBeGreaterThan(0.85);
  });

  it.each([
    { density: 0.5 },
    { density: 1 },
    { density: 2 },
    { isGentle: true },
    { hasHairpin: false },
  ])(
    'is fair: the careful pilot takes every ring unhurt, without the dodge (%o)',
    {
      timeout: SLOW,
    },
    (options) => {
      const times = seeds(12).map((seed) => {
        const s = fly(seed, carefulPilot({ dodges: false }), options);
        expect(s.hits, `seed ${seed}`).toBe(0);
        expect(s.gates, `seed ${seed}`).toBe(6);
        expect(s.outcome, `seed ${seed}`).toBe('arrived');
        return s.seconds / s.leg.par!;
      });
      times.sort((a, b) => a - b);
      // Par is its time and a quarter more.
      expect(times[6]).toBeGreaterThan(0.75);
      expect(times[6]).toBeLessThan(0.85);
    },
  );

  it('never hits a pilot who creeps, but costs all the time to par and more', {
    timeout: SLOW,
  }, () => {
    for (const seed of seeds(6)) {
      const s = fly(seed, carefulPilot({ dodges: false, cruise: 75 }));
      expect(s.hits, `seed ${seed}`).toBe(0);
      expect(s.seconds).toBeGreaterThan(s.leg.par! * 1.3);
    }
  });

  it('leaves a ship that nobody touches alone for five seconds and through the first ring', () => {
    for (const seed of seeds(100)) {
      const s = fly(seed, () => idle(), {}, 5);
      expect(s.hits, `seed ${seed}`).toBe(0);
      expect(s.gates, `seed ${seed}`).toBe(1);
    }
  });

  it('lets somebody who has never flown arrive on the first map with at least half its rings', {
    timeout: SLOW,
  }, () => {
    const flights = seeds(60).map((seed) => flyOn(makeFirstMap(seed), firstTimer()));
    const isGood = (s: momentum.Flight) =>
      s.outcome === 'arrived' && s.gates >= 3 && s.seconds < 2 * s.leg.par!;
    const share = flights.filter(isGood).length / 60;
    const hits = flights.reduce((sum, s) => sum + s.hits, 0) / 60;
    console.log(`a first-timer makes it in ${(share * 100).toFixed(0)}%, ${hits.toFixed(2)} hits`);
    // The floor is four in five.
    expect(share).toBeGreaterThan(0.9);
  });

  it('gives the first map a par of its own, for the mist', { timeout: SLOW }, () => {
    const shares = seeds(12).map((seed) => {
      const s = flyOn(makeFirstMap(seed), carefulPilot({ dodges: false }));
      expect([s.hits, s.gates, s.outcome], `seed ${seed}`).toEqual([0, 6, 'arrived']);
      return s.seconds / s.leg.par!;
    });
    shares.sort((a, b) => a - b);
    expect(shares[6]).toBeGreaterThan(0.75);
    expect(shares[6]).toBeLessThan(0.85);
  });
});
