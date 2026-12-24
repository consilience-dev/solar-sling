import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeFlankMap } from './flank';

const SLOW = 120_000;
/** The ship as it is with its keel folded for good. The page offers both, and this course has to work for both. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0 };
const ENTRY_W = 0.8;
/** How high over the ground the low pilot flies between the rings, cu. */
const LOW = 65;

type Vec = [x: number, y: number, z: number];
type Flight = momentum.Flight;
type Place = momentum.FlightPickup;

const { carefulPilot, casualPilot, firstTimer, idle } = momentum;
const leg = makeFlankMap();
const { landmark: planet, gates, destination } = leg;
const ASIDE = [-40, -20, 0, 20, 40];

const dot = (a: Readonly<Vec>, b: Readonly<Vec>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Readonly<Vec>): number => Math.sqrt(dot(a, a));
const speedOf = (s: Flight): number => size([s.vx, s.vy, s.vz]);
const over = (p: Place): number =>
  size([p.x - planet.x, p.y - planet.y, p.z - planet.z]) - planet.radius;
/** Away from the planet at ring 2, and along its ground there. */
const depth = size([planet.x, planet.y, 0]);
const out: Vec = [-planet.x / depth, -planet.y / depth, 0];
const along: Vec = [out[1], -out[0], 0];
const middle = (all: number[]): number => all.toSorted((a, b) => a - b)[all.length >> 1]!;

/**
 * Somebody who knows the track and flies it by hand at full thrust: down under the thin air after ring 1, through
 * ring 2, and close over the ground again until ring 3. With `isBoosting` it boosts wherever it flies straight.
 */
function lowFlier(top: number, isBoosting: boolean): momentum.Pilot {
  const [first, second, third] = gates.map((g): Place => g) as [Place, Place, Place];
  const lower = (p: Place, by: number): Place => {
    return { x: p.x - out[0] * by, y: p.y - out[1] * by, z: p.z };
  };
  const low = (from: Place, to: Place, z: number): Place => {
    const f = (z - from.z) / (to.z - from.z);
    const p = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, z };
    return lower(p, over(p) - LOW);
  };
  const way = [
    lower(first, 25),
    low(first, second, second.z - 450),
    second,
    low(second, third, second.z + 450),
    lower(third, 25),
    lower(destination, 30),
  ];
  let at = 0;
  let boostAt = 0;
  return (s) => {
    while (at < way.length - 1 && s.z > way[at]!.z) at += 1;
    const to = way[at]!;
    const seconds = Math.max(0.35, (to.z - s.z) / Math.max(100, s.vz));
    const x = (to.x - s.x) / seconds - s.vx;
    const y = (to.y - s.y) / seconds - s.vy;
    const more = s.vz < top ? Math.max(12, Math.min(60, top - s.vz)) : 0;
    const change: Vec = [x * 2, y * 2, more];
    const isPushing = size(change) > 6;
    const wanted: Vec = isPushing ? change : [s.vx, s.vy, s.vz];
    const n = wanted.map((v) => v / size(wanted)) as Vec;
    const [ahead, above, beside] = [dot(n, s.nose), dot(n, s.up), dot(n, s.right)];
    const reach = ahead < 0 ? 1 / Math.max(0.05, size([above, beside, 0])) : 1;
    const isOpen = s.z > second.z + 100 || (s.z > 120 && s.z < 500);
    const isStraight = s.nose[2] > 0.98 && Math.abs(x) + Math.abs(y) < 25;
    const boost = isBoosting && isOpen && isStraight && s.seconds > boostAt;
    if (boost) boostAt = s.seconds + 0.5;
    return {
      ...idle(),
      pitch: 5 * above * reach - 0.9 * s.pitchRate,
      yaw: 5 * beside * reach - 0.9 * s.yawRate,
      roll: 4 * s.right[0] - 0.5 * s.rollRate,
      thrust: isPushing && ahead > 0.93,
      boost,
    };
  };
}

const launch = (on: momentum.FlightLeg = leg) =>
  momentum.createFlight(on, ENTRY_W, { ...FREE, startFuel: 100 });

/** The same pilot from 25 places round the start. */
function flyAll(name: string, make: () => momentum.Pilot) {
  let top = 0;
  const flights = ASIDE.flatMap((x) =>
    ASIDE.map((y) => {
      const s = launch();
      s.x += x;
      s.y += y;
      const pilot = make();
      while (s.outcome === null && s.seconds < 2 * leg.par) {
        momentum.stepFlight(s, pilot(s), DT);
        top = Math.max(top, speedOf(s));
      }
      return s;
    }),
  );
  const isThere = (s: Flight) => s.outcome === 'arrived' && s.gates >= 2;
  const sum = (of: (s: Flight) => number) => flights.reduce((all, s) => all + of(s), 0);
  const result = {
    seconds: middle(flights.map((s) => s.seconds)),
    there: flights.filter(isThere).length,
    rings: sum((s) => s.gates) / flights.length,
    hits: sum((s) => s.hits),
    top,
  };
  const { seconds, there, rings, hits } = result;
  console.log(
    `${name}: ${seconds.toFixed(1)} s, ${there} of 25 there, ${rings.toFixed(1)} rings, ${hits} hits, top ${top.toFixed(0)}`,
  );
  return result;
}

describe('flying the flank', () => {
  it('brings a pilot who has never flown there within twice par, with half the rings', {
    timeout: SLOW,
  }, () => {
    for (const tool of ['none', 'stall', 'brake'] as const) {
      const { there, top } = flyAll(`first-timer, ${tool}`, () => firstTimer(tool));
      // The floor is four of five.
      expect(there).toBeGreaterThanOrEqual(20);
      expect(top).toBeLessThanOrEqual(600.001);
    }
  });

  it('is faster for those who dive under the thin air', { timeout: SLOW }, () => {
    const careful = flyAll('careful', () => carefulPilot({ dodges: false }));
    const casual = flyAll('casual', () => casualPilot());
    const low = flyAll('low', () => lowFlier(500, false));
    const boosted = flyAll('low, boosted', () => lowFlier(400, true));
    for (const { there, rings, hits, top } of [careful, casual, low, boosted]) {
      expect([there, hits]).toEqual([25, 0]);
      // The boosted one is a script: at 500 cu/s it may miss a ring once in the 25 flights.
      expect(rings).toBeGreaterThanOrEqual(top > 500 ? 2.9 : 3);
      expect(top).toBeLessThanOrEqual(600.001);
    }
    expect(leg.par / careful.seconds).toBeCloseTo(1.25, 1);
    expect(low.seconds).toBeLessThan(0.65 * careful.seconds);
    expect(boosted.seconds).toBeLessThan(0.9 * low.seconds);
  });

  it.each([160, 600])('has ground that throws a ship back out every time, at %d cu/s', (speed) => {
    const s = launch();
    const down = out.map((v) => -v) as Vec;
    const [x, y] = out.map((v) => 150 * v);
    Object.assign(s, { x, y, z: planet.z, vx: down[0] * speed, vy: down[1] * speed, vz: 0 });
    Object.assign(s, { nose: down, up: along, right: [0, 0, 1] });
    let lowest = over(s);
    while (s.hits < 3 && s.outcome === null && s.seconds < 30) {
      momentum.stepFlight(s, { ...idle(), thrust: true }, DT);
      lowest = Math.min(lowest, over(s));
    }
    expect(s.hits).toBe(3);
    expect(lowest).toBeGreaterThan(0);
  });

  it('has ground that the look ahead sees', () => {
    // Without the air, which would stop the ship before it gets there.
    const s = launch({ ...leg, mist: [] });
    const [x, y] = out.map((v) => 150 * v);
    Object.assign(s, { x, y, z: planet.z, vx: -160 * out[0], vy: -160 * out[1], vz: 0 });
    const last = momentum.predictPath(s, 5).at(-1)!;
    expect(last.seconds).toBeLessThan(3);
    expect(over(last)).toBeLessThan(30);
    expect(over(last)).toBeGreaterThan(0);
  });

  it('does not hurt a ship that nobody flies', () => {
    const s = launch();
    while (s.seconds < 2 * leg.par && s.outcome === null) momentum.stepFlight(s, idle(), DT);
    expect(s.hits).toBe(0);
  });
});
