import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeRingMap, type RingMapOptions } from './rings';

/** Dozens of simulated flights take longer than the default limit on a busy machine. */
const SLOW = 120_000;
const ENTRY_W = 0.8;
const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

const { carefulPilot, casualPilot, idle } = momentum;

function fly(seed: number, pilot: momentum.Pilot, options?: RingMapOptions, seconds = 200) {
  const s = momentum.createFlight(makeRingMap(seed, options), ENTRY_W, {
    ...momentum.FLIGHT_TUNING,
  });
  while (s.outcome === null && s.seconds < seconds) momentum.stepFlight(s, pilot(s), DT);
  return s;
}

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

  it.each([{ density: 0.5 }, { density: 1 }, { density: 2 }, { isGentle: true }])(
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
      expect(s.seconds).toBeGreaterThan(s.leg.par! * 1.2);
    }
  });

  it('leaves a ship that nobody touches alone for five seconds and through the first ring', () => {
    for (const seed of seeds(100)) {
      const s = fly(seed, () => idle(), {}, 5);
      expect(s.hits, `seed ${seed}`).toBe(0);
      expect(s.gates, `seed ${seed}`).toBe(1);
    }
  });
});
