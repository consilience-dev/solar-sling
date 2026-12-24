import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { makeRingMap } from './index';

const DT = 1 / 120;
const LONG = 120;
const KEEL = { ...momentum.FLIGHT_TUNING, startFuel: 100 };
const FREE = { ...KEEL, keelBite: 0 };

function fly(seed: number, pilot: momentum.Pilot, tuning = FREE): momentum.Flight {
  const s = momentum.createFlight(makeRingMap(seed, { hasHairpin: false }), 0.8, { ...tuning });
  while (s.outcome === null && s.seconds < LONG) momentum.stepFlight(s, pilot(s), DT);
  return s;
}

describe('the sling on ring maps without mist', () => {
  it('takes a pilot who never slows down through every ring, sooner than one who does', () => {
    const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
    const middle = (pilot: () => momentum.Pilot) => {
      const flights = seeds.map((seed) => fly(seed, pilot()));
      const home = flights.filter((s) => s.outcome === 'arrived');
      const seconds = flights.map((s) => (s.outcome === 'arrived' ? s.seconds : LONG));
      seconds.sort((a, b) => a - b);
      return { home: home.length, seconds: seconds[seconds.length >> 1]!, flights };
    };
    const slinger = middle(momentum.slingerPilot);
    // Neither of the two dodges, so that only the sling is measured.
    const careful = middle(() => momentum.carefulPilot({ dodges: false }));
    console.log(
      `sling ${slinger.home}/12 in ${slinger.seconds.toFixed(1)} s, careful ${careful.home}/12 in ${careful.seconds.toFixed(1)} s`,
    );
    expect(slinger.home).toBeGreaterThanOrEqual(11);
    expect(slinger.flights.every((s) => s.slings > 0)).toBe(true);
    expect(slinger.seconds).toBeLessThan(0.85 * careful.seconds);
  });

  it('is sooner through on the ship that has a keel as well, and is hardly ever hit', () => {
    const seeds = Array.from({ length: 12 }, (_, i) => i + 1);
    const all = (pilot: () => momentum.Pilot) => {
      const flights = seeds.map((seed) => fly(seed, pilot(), KEEL));
      expect(flights.filter((s) => s.outcome === 'arrived').length).toBeGreaterThanOrEqual(11);
      const seconds = flights.map((s) => s.seconds).sort((a, b) => a - b);
      return { flights, middle: seconds[seconds.length >> 1]! };
    };
    const slinger = all(momentum.slingerPilot);
    const engine = all(momentum.enginePilot);
    const racer = all(momentum.racerPilot);
    console.log(
      `keel and sling ${slinger.middle.toFixed(1)} s, racer ${racer.middle.toFixed(1)} s, keel ${engine.middle.toFixed(1)} s`,
    );
    expect(slinger.middle).toBeLessThan(engine.middle);
    // Speed is worth having, though the line takes some of it at every ring.
    expect(racer.middle).toBeLessThan(0.9 * slinger.middle);
    expect(slinger.flights.reduce((sum, s) => sum + s.hits, 0)).toBeLessThanOrEqual(3);
  });
});
