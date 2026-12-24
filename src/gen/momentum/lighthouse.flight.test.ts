import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { crossing, momentum } from '@/sim';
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

/** Without the sling, which wins more than a second in front of the star. */
const WAYS: Record<'over' | 'under', Way> = {
  over: { first: [-251, 234, -238], second: [30, 332, 29], speeds: [365, 337, 526] },
  under: { first: [-53, -299, -333], second: [258, -271, -57], speeds: [398, 390, 422] },
};
/** Over the star, lower and slower. */
const BRIGHT: Way = { first: [-289, 96, -166], second: [-145, 302, 13], speeds: [278, 276, 683] };

/** In front of the star, on the sling and lower than any of ours. */
const QUICK = (): momentum.Pilot => {
  const [x, y, z] = plus(at(star), [-151, -35, -385]);
  const { x: gx, y: gy, z: gz } = gate;
  return linePilot({
    stops: [
      { x, y, z, speed: 499, sling: true },
      { x: gx, y: gy, z: gz, speed: 625 },
    ],
  });
};

describe('the Lighthouse', () => {
  it('is flown over the star as quickly as under it', { timeout: SLOW }, () => {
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
    // So near that a pilot has to try them.
    expect(Math.max(...times)).toBeLessThan(1.1 * Math.min(...times));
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
        // It gets there last of all, though the road lets a ship keep the speed of its first push.
        expect(s.seconds).toBeGreaterThan(17);
      }
  });

  it('lets go of a ship that flies: the trigger works on the road from the start', () => {
    const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
    const seen: number[] = [];
    while (s.seconds < 5) {
      momentum.stepFlight(s, { ...idle(), thrust: true }, DT);
      if (s.mist > 0.5) seen.push(size([s.vx, s.vy, s.vz]));
    }
    expect(seen.length).toBeGreaterThan(20);
    // In version 3 it fell from 350 to 210 there.
    expect(seen.at(-1)).toBeGreaterThanOrEqual(seen[0]!);
  });

  it('carries a ship that nobody flies past the star and through the gate, from every side', {
    timeout: SLOW,
  }, () => {
    const { middle: core, radius } = leg.arrival;
    for (let turn = 0; turn < 360; turn += 15) {
      const angle = (turn * Math.PI) / 180;
      const from: [number, number] = [
        core[0] + radius * Math.cos(angle),
        core[1] + radius * Math.sin(angle),
      ];
      const { s } = fly(() => idle(), from, 60);
      expect([turn, s.outcome, s.hits]).toEqual([turn, 'arrived', 0]);
      expect(s.seconds).toBeLessThan(leg.par);
    }
  });

  it('brings back whoever misses the gate, as far as 1,500 cu to the side', () => {
    const [nx, ny, nz] = gate.normal;
    const right = unit([nz, 0, -nx]);
    const up: Vec = [ny * right[2], nz * right[0] - nx * right[2], -ny * right[0]];
    for (const off of [250, 500, 1000, 1500])
      for (const side of [right, up, plus([0, 0, 0], right, -1), plus([0, 0, 0], up, -1)]) {
        const from = plus(plus(at(gate), side, off), gate.normal as Vec, 50);
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        Object.assign(s, { x: from[0], y: from[1], z: from[2], charge: 1.2 });
        Object.assign(s, { vx: 300 * nx, vy: 300 * ny, vz: 300 * nz });
        s.gateTaken.fill(1);
        while (s.outcome === null && s.seconds < 20) momentum.stepFlight(s, idle(), DT);
        expect([off, s.outcome, s.hits]).toEqual([off, 'arrived', 0]);
      }
  });

  it('is a quarter quicker along the buoys for whoever holds the trigger', () => {
    const alone = fly(() => idle(), [0, 0], 60);
    expect(alone.s.outcome).toBe('arrived');
    expect(fly(follower(600)).time).toBeLessThan(0.75 * alone.time);
  });

  it('keeps its gate shut for whoever flies straight at it', { timeout: SLOW }, () => {
    const best = Math.min(...Object.values(WAYS).map((line) => fly(along(line)).time));
    for (const x of ASIDE) {
      const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
      s.x += x;
      let first: number | null = null;
      while (s.outcome === null && s.seconds < 1.3 * best) {
        const to = plus(at(gate), at(s), -1);
        momentum.stepFlight(s, push(s, to, true), DT);
        if (first === null && size(to) < gate.radius) first = s.charge;
      }
      // It is there in no time, without the light that opens the gate, and has to come back.
      expect(first).toBeLessThan(1);
      expect(s.outcome).toBeNull();
    }
  });

  it('lets everybody arrive, from the first flight on', { timeout: SLOW }, () => {
    const pilots: [() => momentum.Pilot, hits: number][] = [
      [() => firstTimer(), 2],
      // It flies straight at the star, and since version 4 the road no longer slows it before it gets there.
      [() => firstTimer('stall'), 2],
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
    expect(fly(QUICK()).time).toBeLessThan(0.95 * times[3]!);
    // By the ship's clock over the leg, which a race goes by, nobody is without a rival within reach.
    const legs = flights.map(({ s, time }) => time + crossing.secondsAboard(4, s.charge));
    legs.slice(1).forEach((leg, i) => {
      expect(leg).toBeLessThan(legs[i]! - 1.5);
      expect(leg).toBeGreaterThan(0.8 * legs[i]!);
    });
  });

  it('is shown by its three best as one turn round the back, on the engine and never against the way', () => {
    const { pilot: third, ace, legend } = lighthouseLines();
    const crew: [momentum.Line, floor: number][] = [
      [third, 280],
      [ace, 330],
      [legend, 330],
    ];
    const nearest = crew.map(([line, floor]) => {
      const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
      const pilot = linePilot(line);
      let [braked, near, slowest, behind] = [0, Infinity, Infinity, 0];
      while (s.outcome === null && s.seconds < 20) {
        const input = pilot(s);
        const way: Vec = [s.vx, s.vy, s.vz];
        const off = size(plus(at(s), at(star), -1)) - star.radius;
        // Ten degrees and more past square to the way.
        if (input.thrust && dot(s.nose, unit(way)) < -0.17) braked += DT;
        if (off < 600) slowest = Math.min(slowest, size(way));
        near = Math.min(near, off);
        if (behind === 0 && s.x > star.x && s.z - star.z > Math.abs(s.y - star.y))
          behind = s.z - star.z;
        momentum.stepFlight(s, input, DT);
      }
      expect(s.slings).toBe(1);
      expect(braked).toBeLessThan(0.1);
      expect(slowest).toBeGreaterThan(floor);
      // Round the back, and no higher over it than behind it.
      expect(behind).toBeGreaterThan(star.radius);
      return near;
    });
    // They differ by how close they dare to pass.
    expect(nearest[1]).toBeLessThan(0.5 * nearest[0]!);
    expect(nearest[2]).toBeLessThan(0.5 * nearest[1]!);
  });

  it('gives the quick way no more light than the gate asks for, and more to who takes the time', {
    timeout: SLOW,
  }, () => {
    const [quick, bright] = [fly(along(WAYS.under)), fly(along(BRIGHT))];
    expect(quick.s.charge).toBeLessThan(1.15);
    expect(bright.s.charge).toBeGreaterThan(1.7);
    expect(bright.s.hits).toBe(0);
    expect(bright.time).toBeGreaterThan(1.15 * quick.time);
  });

  it('opens for whoever only follows the buoys, half a second late', { timeout: SLOW }, () => {
    const flights = ASIDE.flatMap((x) => ASIDE.map((y) => fly(follower(), [x, y])));
    expect(flights.map(({ s }) => s.outcome)).toEqual(flights.map(() => 'arrived'));
    expect(flights.map(({ s }) => s.hits)).toEqual(flights.map(() => 0));
    const time = middle(flights.map((f) => f.time));
    expect(time).toBeLessThan(leg.par);
    // It is safe, and never the quickest.
    expect(time).toBeGreaterThan(1.3 * fly(along(WAYS.under)).time);
  });

  it('carries a ship that is left alone along the road for a while, unhurt', () => {
    const { s } = fly(() => idle(), [0, 0], 30);
    expect(s.hits).toBe(0);
    expect(s.charge).toBeGreaterThan(1);
  });
});
