import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeCorner } from './corner';
import { makeFlankMap } from './flank';
import { makeGlideMap } from './glide';
import { makeFirstMap, makeRingMap } from './rings';

/** The courses flown with a keel. Speed has to pay on them, and par comes from the pilot who uses the engine. */
const SLOW = 120_000;
const ENTRY_W = 0.8;
const PLACES = [-40, 0, 40].flatMap((x) => [-40, 0, 40].map((y): [number, number] => [x, y]));

const { carefulPilot, enginePilot, firstTimer, idle } = momentum;
const hasKeel = true;
const slow = () => carefulPilot({ dodges: false });
const corner = makeCorner({ hasKeel });

function fly(leg: momentum.FlightLeg, pilot: momentum.Pilot, [x, y] = [0, 0], seconds = 150) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...momentum.FLIGHT_TUNING, startFuel: 100 });
  s.x += x!;
  s.y += y!;
  while (s.outcome === null && s.seconds < seconds) momentum.stepFlight(s, pilot(s), DT);
  return s;
}
const middle = (all: number[]) => all.toSorted((a, b) => a - b)[all.length >> 1]!;
const arrived = (flights: momentum.Flight[]) => {
  for (const s of flights) expect(s.outcome, `seed ${s.leg.seed}`).toBe('arrived');
  return middle(flights.map((s) => s.seconds));
};
const isGood = (s: momentum.Flight) =>
  s.outcome === 'arrived' && s.gates >= s.leg.gates.length / 2 && s.seconds < 2 * s.leg.par!;

describe('courses for a ship with a keel', () => {
  it.each([
    { name: 'course 1', leg: makeFirstMap(1, 1, { hasKeel }) },
    { name: 'course 2', leg: makeRingMap(1, { isGentle: true, hasKeel }) },
    { name: 'course 3', leg: makeRingMap(2, { hasHairpin: false, hasKeel }) },
    { name: 'a hairpin', leg: makeRingMap(2, { hasKeel }) },
    { name: 'the corner', leg: corner },
    { name: 'the glide map', leg: makeGlideMap({ hasKeel }) },
  ])('pay for the engine by at least 15% on $name', { timeout: SLOW }, ({ name, leg }) => {
    const [engine, careful] = [enginePilot, slow].map((make) =>
      arrived(PLACES.map((at) => fly(leg, make(), at))),
    ) as [number, number];
    const gain = 1 - engine / careful;
    console.log(
      `${name}: engine ${engine.toFixed(1)} s, careful ${careful.toFixed(1)} s, ${(gain * 100).toFixed(0)}%, par ${leg.par!.toFixed(1)}`,
    );
    expect(gain).toBeGreaterThanOrEqual(0.15);
  });

  it.each([
    { kind: 'mist', make: (seed: number) => makeFirstMap(seed, 1, { hasKeel }) },
    { kind: 'gentle', make: (seed: number) => makeRingMap(seed, { isGentle: true, hasKeel }) },
    { kind: 'open', make: (seed: number) => makeRingMap(seed, { hasHairpin: false, hasKeel }) },
    { kind: 'hairpin', make: (seed: number) => makeRingMap(seed, { hasKeel }) },
    { kind: 'corner', make: () => corner },
    { kind: 'glide', make: () => makeGlideMap({ hasKeel }) },
    { kind: 'flank', make: () => makeFlankMap({ hasKeel }) },
  ])('have a par a quarter over the engine pilot ($kind)', { timeout: SLOW }, ({ make }) => {
    // Ring maps differ a lot from seed to seed, so there are many of them.
    const flights = Array.from({ length: 27 }, (_, i) =>
      fly(make(i + 1), enginePilot(), PLACES[i % PLACES.length]),
    );
    const shares = flights.flatMap((s) =>
      s.outcome === 'arrived' ? [s.leg.par! / s.seconds] : [],
    );
    expect(shares.length).toBeGreaterThanOrEqual(24);
    expect(middle(shares)).toBeGreaterThan(1.15);
    expect(middle(shares)).toBeLessThan(1.38);
  });

  it('let somebody who has never flown arrive in time, with half the rings', {
    timeout: SLOW,
  }, () => {
    const first = Array.from({ length: 30 }, (_, i) => makeFirstMap(i + 1, 1, { hasKeel }));
    for (const tool of ['none', 'stall', 'brake'] as const) {
      const mist = first.filter((leg) => isGood(fly(leg, firstTimer(tool)))).length;
      const [round, flank] = [corner, makeFlankMap({ hasKeel })].map(
        (leg) => PLACES.filter((at) => isGood(fly(leg, firstTimer(tool), at))).length,
      );
      console.log(`first-timer, ${tool}: mist ${mist} of 30, corner ${round} of 9, flank ${flank}`);
      // The floor is four in five.
      expect(mist).toBeGreaterThanOrEqual(24);
      expect(round).toBeGreaterThanOrEqual(8);
      expect(flank).toBeGreaterThanOrEqual(8);
    }
  });

  it('leave a drifting ship at the corner unhurt, and a way out of it', { timeout: SLOW }, () => {
    for (const at of PLACES) expect(fly(corner, () => idle(), at, 40).hits).toBe(0);
    for (let wait = 8; wait < 44; wait += 1) {
      const pilot = firstTimer();
      const s = fly(corner, (f) => (f.seconds < wait ? idle() : pilot(f)));
      expect(s.outcome, `after ${wait} s`).toBe('arrived');
    }
  });
});
