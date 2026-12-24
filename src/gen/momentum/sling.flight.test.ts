import { describe, expect, it } from 'vitest';
import { momentum } from '@/sim';
import { makeLadderMap, makeRingMap } from './index';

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

  it('has a racer who mends a swing with one dodge, onto the ring', () => {
    const seeds = Array.from({ length: 6 }, (_, i) => i + 1);
    let dodges = 0;
    for (const seed of seeds) {
      const s = momentum.createFlight(makeRingMap(seed, { hasHairpin: false }), 0.8, { ...FREE });
      const pilot = momentum.menderPilot(346);
      while (s.outcome === null && s.seconds < LONG) {
        momentum.stepFlight(s, pilot(s), DT);
        if (!s.events.some((e) => e.type === 'dodge')) continue;
        dodges += 1;
        const ring = s.leg.gates.find((g, i) => !g.isBonus && s.gateTaken[i] === 0)!;
        const [x, y, z] = [ring.x - s.x, ring.y - s.y, ring.z - s.z];
        const along = (x * s.vx + y * s.vy + z * s.vz) / Math.hypot(s.vx, s.vy, s.vz);
        expect(along).toBeGreaterThan(0);
      }
      expect(s.dodges).toBeLessThanOrEqual(s.slings);
    }
    expect(dodges).toBeGreaterThan(0);
  });
});

describe('the pilot who listens', () => {
  it('holds the trigger until it is told, half a second late, and does not touch it while too fast', () => {
    const far = 1e6;
    const s = momentum.createFlight(
      {
        ...{ seed: 0, length: far, rocks: [], wisps: [], orbs: [] },
        gates: [{ x: 0, y: 0, z: far, radius: 50 }],
        destination: { x: 0, y: 0, z: far + 100, radius: 130, name: 'Test' },
      },
      0.8,
      { ...FREE },
    );
    const pilot = momentum.listeningPilot();
    let off = 0;
    while (s.seconds < 10) {
      const hands = pilot(s);
      if (!hands.thrust && off === 0) off = s.seconds;
      if (off > 0) expect(hands.thrust).toBe(false);
      momentum.stepFlight(s, hands, DT);
    }
    // It is past 350 by then, so the three seconds decide.
    expect(off).toBeGreaterThan(3.4);
    expect(off).toBeLessThan(3.7);
  });
});

describe('going back to the last ring', () => {
  const { backCost } = momentum.FLIGHT_TUNING;
  // The ring maps that the page has as courses.
  const courses = [
    makeLadderMap(2),
    makeLadderMap(3),
    makeRingMap(4, { hasHairpin: true }),
    makeRingMap(5, { hasHairpin: true }),
  ];
  const all = (pilot: () => momentum.Pilot) =>
    courses.map((leg) => {
      const s = momentum.createFlight(leg, 0.8, { ...FREE });
      const flies = pilot();
      while (s.outcome === null && s.seconds < LONG) momentum.stepFlight(s, flies(s), DT);
      expect(s.outcome).toBe('arrived');
      return s;
    });

  it.each([0, 1, 2, 3])(
    'comes so late and costs so much that nobody gains by flying away for it, map %i',
    (map) => {
      // Nine starts beside each other, as one flight may go wrong for an honest pilot.
      const starts = [-40, 0, 40].flatMap((x) => [-40, 0, 40].map((y) => [x, y] as const));
      const middle = (leg: momentum.FlightLeg, pilot: () => momentum.Pilot): number => {
        const clocks = starts.map(([x, y]) => {
          const s = momentum.createFlight(leg, 0.8, { ...FREE });
          Object.assign(s, { x, y });
          const flies = pilot();
          while (s.outcome === null && s.seconds < LONG) momentum.stepFlight(s, flies(s), DT);
          return s.outcome === 'arrived' ? momentum.clockOf(s) : LONG;
        });
        return clocks.sort((p, q) => p - q)[4]!;
      };
      const leg = courses[map]!;
      // At every ring, or only where the way on turns by more than 60 degrees.
      const cheats = [1, 0.5].map((turn) => middle(leg, () => momentum.cheatingPilot(turn)));
      const cheat = Math.min(...cheats);
      const slinger = middle(leg, momentum.slingerPilot);
      console.log(`cheat ${cheat.toFixed(1)} s, slinger ${slinger.toFixed(1)} s, at ${backCost} s`);
      expect(cheat).toBeLessThan(LONG);
      expect(cheat).toBeGreaterThan(1.1 * slinger);
    },
  );

  it('brings somebody home who holds the trigger and always points at the ring', () => {
    const safe = courses.map((course) => {
      const leg = { ...course, isSafe: true };
      const s = momentum.createFlight(leg, 0.8, { ...FREE });
      const pilot = momentum.returningFirstTimer();
      while (s.outcome === null && s.seconds < LONG) momentum.stepFlight(s, pilot(s), DT);
      return s;
    });
    expect(safe.map((s) => s.outcome)).toEqual(courses.map(() => 'arrived'));
  });

  it('is not needed by somebody as slow to react who pushes against the drift', () => {
    expect(all(momentum.pushingPilot).every((s) => s.returns === 0)).toBe(true);
  });
});
