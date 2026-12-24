import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { momentum } from '@/sim';
import { makeLighthouse } from './lighthouse';

const SLOW = 120_000;
/** The ship as everybody flies it: it keeps its drift, and has no keel. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100 };
const ENTRY_W = 0.8;
const ASIDE = [-40, 0, 40];

type Vec = [x: number, y: number, z: number];
type Flight = momentum.Flight;

const { carefulPilot, casualPilot, firstTimer, idle, slingerPilot } = momentum;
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
interface Line {
  first: Vec;
  second: Vec;
  speeds: Vec;
}

/** Somebody who knows a way and flies it by hand, without the sling, the dodge or a boost. */
function along({ first, second, speeds }: Line): momentum.Pilot {
  const stops = [plus(at(star), first), plus(at(star), second), at(gate)];
  let on = 0;
  let last = Number.POSITIVE_INFINITY;
  return (s) => {
    let way = plus(stops[on]!, at(s), -1);
    const far = size(way);
    if (on < 2 && (far < 60 || (far > last && far < 250))) {
      on += 1;
      last = Number.POSITIVE_INFINITY;
      way = plus(stops[on]!, at(s), -1);
    } else last = far;
    const change = plus(plus([0, 0, 0], unit(way), speeds[on]!), [s.vx, s.vy, s.vz], -1);
    const out = plus(at(s), at(star), -1);
    const { pull, near } = leg.pulls![0]!;
    const weight = pull * Math.min(1, (near / size(out)) ** 2);
    const need = plus(plus([0, 0, 0], change, 2.5), unit(out), weight);
    return push(s, need, size(need) > 50);
  };
}

/** Flies from buoy to buoy at one speed, and sees everything half a second late. It knows nothing else. */
function follower(speed = 220): momentum.Pilot {
  const seen: Vec[] = [];
  let on = 0;
  return (s) => {
    const { guide } = leg;
    while (on < guide.length - 1 && size(plus(at(guide[on]!), at(s), -1)) < 150) on += 1;
    const way = unit(plus(at(guide[on]!), at(s), -1));
    seen.push(plus([-s.vx, -s.vy, -s.vz], way, speed));
    const change = seen.length > 0.5 / DT ? seen.shift()! : seen[0]!;
    return push(s, change, size(change) > 15);
  };
}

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

const WAYS: Record<'front' | 'over' | 'under' | 'behind', Line> = {
  front: { first: [168, -174, -329], second: [195, -273, -470], speeds: [469, 106, 552] },
  over: { first: [-3, 287, -252], second: [-58, 408, -411], speeds: [488, 103, 509] },
  under: { first: [58, -377, -265], second: [128, -357, -305], speeds: [411, 410, 595] },
  behind: { first: [-302, 95, -224], second: [166, 328, 222], speeds: [458, 475, 544] },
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
    expect(careful.s.hits).toBe(0);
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

  it('does not open for whoever goes straight to the gate', { timeout: SLOW }, () => {
    const { s } = fly((state) => push(state, plus(at(gate), at(state), -1), true), [0, 0], 12);
    expect(s.charge).toBeLessThan(1);
    expect(s.outcome).toBeNull();
  });

  it('lets everybody arrive, from the first flight on', { timeout: SLOW }, () => {
    const pilots: [() => momentum.Pilot, hits: number][] = [
      [() => firstTimer(), 2],
      [() => firstTimer('stall'), 1],
      [casualPilot, 2],
      [() => carefulPilot({ dodges: false }), 0],
      [slingerPilot, 1],
    ];
    for (const [make, hits] of pilots) {
      const flights = ASIDE.flatMap((x) => ASIDE.map((y) => fly(make(), [x, y])));
      expect(flights.map(({ s }) => s.outcome)).toEqual(flights.map(() => 'arrived'));
      expect(middle(flights.map(({ s }) => s.hits))).toBeLessThanOrEqual(hits);
      expect(middle(flights.map(({ time }) => time))).toBeLessThan(leg.par);
    }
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
