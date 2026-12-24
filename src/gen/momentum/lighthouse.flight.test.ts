import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { lighthouseLines, makeLighthouse } from './lighthouse';

const SLOW = 120_000;
/** The ship as everybody flies it: it keeps its drift, and has no keel. It arrives without boosts. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 };
const ENTRY_W = 0.8;
const ASIDE = [-40, 0, 40];

type Vec = [x: number, y: number, z: number];
type Flight = momentum.Flight;

const { carefulPilot, casualPilot, firstTimer, idle, linePilot, slingerPilot } = momentum;
const leg = makeLighthouse();
const { landmark: star, destination: gate } = leg;

const plus = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: Readonly<Vec>, b: Readonly<Vec>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Readonly<Vec>): number => Math.sqrt(dot(a, a));
const unit = (a: Vec): Vec => plus([0, 0, 0], a, 1 / (size(a) || 1));
const at = (p: { x: number; y: number; z: number }): Vec => [p.x, p.y, p.z];
const middle = (all: number[]): number => all.toSorted((a, b) => a - b)[all.length >> 1]!;

/** Turns the nose along a push, and thrusts once it points there. */
function push(s: Flight, way: Vec, isNeeded: boolean): momentum.FlightInput {
  const to = unit(way);
  const [ahead, above, beside] = [dot(to, s.nose), dot(to, s.up), dot(to, s.right)];
  const reach = ahead < 0 ? 1 / Math.max(0.05, Math.hypot(above, beside)) : 1;
  return {
    ...idle(),
    pitch: 5 * above * reach - 0.9 * s.pitchRate,
    yaw: 5 * beside * reach - 0.9 * s.yawRate,
    thrust: isNeeded && ahead > 0.9,
  };
}

/** A way past the star: two places, as seen from its middle, and the speeds to each and to the gate, cu/s. */
interface Way {
  first: Vec;
  second: Vec;
  speeds: Vec;
}

const along = ({ first, second, speeds }: Way): momentum.Pilot => {
  const places = [plus(at(star), first), plus(at(star), second), at(gate)];
  return linePilot({ stops: places.map(([x, y, z], i) => ({ x, y, z, speed: speeds[i]! })) });
};

/** Flies from buoy to buoy at one speed, and sees everything half a second late. It knows nothing else. */
const follower = (speed = 220): momentum.Pilot =>
  linePilot({ delay: 0.5, room: 150, stops: leg.guide.map((p) => ({ ...p, speed })) });

function fly(pilot: momentum.Pilot, [x, y]: [number, number] = [0, 0], most = 120) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
  Object.assign(s, { x, y });
  let charged = 0;
  /** Where it passed the star: how high over it and how far beyond it. */
  let side: [number, number] | null = null;
  while (s.outcome === null && s.seconds < most) {
    momentum.stepFlight(s, pilot(s), DT);
    if (charged === 0 && s.charge >= 1) charged = s.seconds;
    if (!side && s.x > star.x) side = [s.y - star.y, s.z - star.z];
  }
  return { s, charged, side: side ?? [0, 0], time: s.outcome === 'arrived' ? s.seconds : most };
}

const WAYS: Record<'front' | 'over' | 'under' | 'behind', Way> = {
  front: { first: [76, -129, -455], second: [148, -126, -373], speeds: [496, 323, 600] },
  over: { first: [372, 594, 307], second: [372, 422, 497], speeds: [600, 181, 600] },
  under: { first: [194, -312, -112], second: [127, -217, 53], speeds: [595, 292, 600] },
  behind: { first: [-125, 265, 145], second: [-16, 295, 231], speeds: [536, 346, 542] },
};

describe('the Lighthouse', () => {
  it('has four ways past the star that take nearly the same time', { timeout: SLOW }, () => {
    const times = Object.entries(WAYS).map(([name, line]) => {
      const { s, side, time } = fly(along(line));
      const [high, beyond] = side;
      const isSideways = Math.abs(beyond) > Math.abs(high);
      expect([
        name,
        isSideways ? (beyond > 0 ? 'behind' : 'front') : high > 0 ? 'over' : 'under',
      ]).toEqual([name, name]);
      expect([name, s.hits]).toEqual([name, 0]);
      return time;
    });
    // Three of them so near that a pilot has to try them.
    const [first, , third, last] = times.toSorted((a, b) => a - b) as [
      number,
      number,
      number,
      number,
    ];
    expect(third).toBeLessThan(1.1 * first);
    expect(last).toBeLessThan(1.15 * first);
  });

  it('is far quicker by any of them than for somebody who takes care, and has fuel for it', {
    timeout: SLOW,
  }, () => {
    const careful = fly(carefulPilot({ dodges: false }));
    const known = fly(along(WAYS.over));
    expect(known.time).toBeLessThan(0.5 * careful.time);
    expect(known.s.fuel).toBeGreaterThan(20);
  });

  it('is not quickest for whoever falls onto the star', { timeout: SLOW }, () => {
    const best = Math.min(...Object.values(WAYS).map((line) => fly(along(line)).time));
    for (const speed of [300, 450, 600]) {
      const first: Vec = [0, 0, -100];
      const { s, time } = fly(
        along({ first, second: [100, 0, -100], speeds: [speed, speed, 550] }),
      );
      expect(s.hits).toBeGreaterThan(0);
      expect(time).toBeGreaterThan(1.1 * best);
    }
  });

  it('carries a ship that only drifts down the last of the road through the gate', () => {
    const [nx, ny, nz] = gate.normal;
    const [right, up]: Vec[] = [unit([nz, 0, -nx]), unit([-nx * ny, nx * nx + nz * nz, -nz * ny])];
    for (const speed of [60, 130])
      for (const [x, y] of [0, 60, 120].flatMap(
        (a) =>
          [
            [a, 0],
            [-a, 0],
            [0, a],
            [0, -a],
          ] as const,
      )) {
        const from = plus(plus(plus(at(gate), gate.normal as Vec, -380), right!, x), up!, y);
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        Object.assign(s, { x: from[0], y: from[1], z: from[2], charge: 2 });
        Object.assign(s, { vx: speed * nx, vy: speed * ny, vz: speed * nz });
        s.gateTaken.fill(1);
        while (s.outcome === null && s.seconds < 10) momentum.stepFlight(s, idle(), DT);
        expect([speed, x, y, s.outcome]).toEqual([speed, x, y, 'arrived']);
      }
  });

  it('carries a ship that does nothing after its first push through the open gate', {
    timeout: SLOW,
  }, () => {
    for (const seconds of [0, 1, 2, 4])
      for (const [x, y] of [
        [0, 0],
        [40, 0],
        [-40, 0],
        [0, 40],
        [0, -40],
      ] as const) {
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        s.x += x;
        s.y += y;
        while (s.outcome === null && s.seconds < 60)
          momentum.stepFlight(s, { ...idle(), thrust: s.seconds < seconds }, DT);
        expect([seconds, x, y, s.outcome, s.hits]).toEqual([seconds, x, y, 'arrived', 0]);
        // It gets there last of all.
        expect(s.seconds).toBeGreaterThan(30);
      }
  });

  it('has the star in the way of whoever flies straight at the gate', { timeout: SLOW }, () => {
    const best = Math.min(...Object.values(WAYS).map((line) => fly(along(line)).time));
    const straight = () => (state: Flight) => push(state, plus(at(gate), at(state), -1), true);
    for (const { s, time } of ASIDE.map((x) => fly(straight(), [x, 0], 60))) {
      expect(s.hits).toBeGreaterThan(0);
      expect(time).toBeGreaterThan(1.3 * best);
    }
  });

  it('lets everybody arrive, from the first flight on', { timeout: SLOW }, () => {
    const pilots: [() => momentum.Pilot, hits: number][] = [
      [() => firstTimer(), 2],
      [() => firstTimer('stall'), 1],
      [casualPilot, 2],
      // Once it is charged it makes straight for the gate, which stands behind the star, and brushes the star.
      [() => carefulPilot({ dodges: false }), 1],
      [slingerPilot, 1],
    ];
    for (const [make, hits] of pilots) {
      const flights = ASIDE.flatMap((x) => ASIDE.map((y) => fly(make(), [x, y])));
      expect(flights.map(({ s }) => s.outcome)).toEqual(flights.map(() => 'arrived'));
      expect(middle(flights.map(({ s }) => s.hits))).toBeLessThanOrEqual(hits);
      expect(middle(flights.map(({ time }) => time))).toBeLessThan(leg.par);
    }
  });

  it('is flown by four of ours, each clearly quicker than the last and none as quick as it can be', {
    timeout: SLOW,
  }, () => {
    const { cadet, pilot, ace, legend } = lighthouseLines();
    const flights = [cadet, pilot, ace, legend].map((line) => fly(linePilot(line)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    const times = flights.map((f) => f.time);
    times.slice(1).forEach((time, i) => {
      expect(time).toBeLessThan(0.93 * times[i]!);
    });
    expect(fly(along(WAYS.front)).time).toBeLessThan(0.95 * times[3]!);
  });

  it('pays for the longer way behind the star with more light than the gate asks for', {
    timeout: SLOW,
  }, () => {
    const [front, behind] = [fly(along(WAYS.front)), fly(along(WAYS.behind))];
    expect(front.s.charge).toBeLessThan(1.1);
    expect(behind.s.charge).toBeGreaterThan(1.4);
  });

  it('opens for whoever only follows the buoys, half a second late', { timeout: SLOW }, () => {
    const flights = ASIDE.flatMap((x) => ASIDE.map((y) => fly(follower(), [x, y])));
    expect(flights.map(({ s }) => s.outcome)).toEqual(flights.map(() => 'arrived'));
    expect(flights.map(({ s }) => s.hits)).toEqual(flights.map(() => 0));
    const time = middle(flights.map((f) => f.time));
    expect(time).toBeLessThan(leg.par);
    // It is safe, and never the quickest.
    expect(time).toBeGreaterThan(1.3 * fly(along(WAYS.behind)).time);
  });

  it('carries a ship that is left alone along the road for a while, unhurt', () => {
    const { s } = fly(() => idle(), [0, 0], 30);
    expect(s.hits).toBe(0);
    expect(s.charge).toBeGreaterThan(1);
  });
});
