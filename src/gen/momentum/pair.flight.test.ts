import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { crossing, map, momentum } from '@/sim';
import { makePair, pairLines } from './pair';

const SLOW = 120_000;
/** The ship as everybody flies it: it keeps its drift, and has no keel. It arrives without boosts. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 };
const ENTRY_W = 0.8;
const ASIDE = [-40, 0, 40];

type Vec = [x: number, y: number, z: number];
type Flight = momentum.Flight;

const { carefulPilot, casualPilot, firstTimer, idle, linePilot, slingerPilot } = momentum;
const leg = makePair();
const { destination: gate, rocks, arrival } = leg;
const HOME = leg.system.at;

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

/** A place on the way, as seen from the middle of the two stars, and how fast to it. */
interface Stop {
  to: Vec;
  speed: number;
}

/**
 * Flies from place to place, the last of them the gate. With `turn` it throws the sling at the place of that number and
 * holds it until the ship flies toward the next.
 */
function knows(stops: Stop[], turn = -1): momentum.Pilot {
  const places = stops.map(({ to }) => plus(at(HOME), to));
  let on = 0;
  let last = Number.POSITIVE_INFINITY;
  let isSwinging = false;
  return (s) => {
    const v: Vec = [s.vx, s.vy, s.vz];
    const far = size(plus(places[on]!, at(s), -1));
    if (!isSwinging && on < places.length - 1 && (far < 60 || (far > last && far < 350))) {
      isSwinging = on === turn;
      on += 1;
      last = Number.POSITIVE_INFINITY;
    } else last = far;
    const way = unit(plus(places[on]!, at(s), -1));
    if (isSwinging && (dot(unit(v), way) > 0.985 || s.mist < 0.05)) isSwinging = false;
    const need = plus(plus([0, 0, 0], way, stops[on]!.speed), v, -1);
    return { ...push(s, need, size(need) > 20), sling: isSwinging };
  };
}

const GATE: Vec = plus(at(gate), at(HOME), -1);
/** Round the large star, close, and out. */
const ONE: Stop[] = [
  { to: [884, -27, -907], speed: 318 },
  { to: GATE, speed: 607 },
];
/** Across the gas, round the small star on the sling, and back to the gate. */
const TWO: Stop[] = [
  { to: [22, -46, -471], speed: 425 },
  { to: [-294, -75, 100], speed: 457 },
  { to: GATE, speed: 700 },
];

function fly(pilot: momentum.Pilot, [x, y]: [number, number] = [0, 0], most = 120) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
  Object.assign(s, { x: s.x + x, y: s.y + y });
  const star: Vec = [0, 0, 0];
  const near = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  while (s.outcome === null && s.seconds < most) {
    momentum.stepFlight(s, pilot(s), DT);
    for (const i of [0, 1])
      near[i] = Math.min(
        near[i]!,
        size(plus(at(s), map.placeAt(rocks[i]!, s.t, star), -1)) - rocks[i]!.radius,
      );
  }
  const time = s.outcome === 'arrived' ? s.seconds : most;
  return { s, near, time, aboard: time + crossing.secondsAboard(4, s.charge) };
}

describe('the Pair', () => {
  it('is a choice: one star is the quicker way out, and both stars the shorter voyage', {
    timeout: SLOW,
  }, () => {
    const [one, two] = [fly(knows(ONE)), fly(knows(TWO, 1))];
    for (const { s } of [one, two]) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    // The first goes nowhere near the small star, and the second skims it.
    expect(one.near[1]).toBeLessThan(200);
    expect(one.near[0]).toBeGreaterThan(1000);
    expect(two.near[0]).toBeLessThan(150);
    // Not so far apart that the slower one is out of the question.
    expect(two.time).toBeGreaterThan(1.1 * one.time);
    expect(two.time).toBeLessThan(1.4 * one.time);
    expect(two.aboard).toBeLessThan(one.aboard - 2);
    expect(two.s.charge).toBeGreaterThan(2 * one.s.charge);
  });

  it('is where the sling pays: without it the way past both stars is seconds slower', {
    timeout: SLOW,
  }, () => {
    const swung = fly(knows(TWO, 1));
    expect(swung.s.slings).toBe(1);
    expect(fly(knows(TWO)).time).toBeGreaterThan(swung.time + 1.5);
  });

  it('is slower for whoever flies straight at the gate, which opens for them all the same', () => {
    const straight = fly(knows([{ to: GATE, speed: 650 }]), [0, 0], 30);
    expect(straight.s).toMatchObject({ outcome: 'arrived', hits: 0 });
    expect(straight.time).toBeGreaterThan(1.08 * fly(knows(ONE)).time);
  });

  it('carries a ship that nobody flies past the stars and through the gate, from every side', {
    timeout: SLOW,
  }, () => {
    for (let turn = 0; turn < 360; turn += 15) {
      const angle = (turn * Math.PI) / 180;
      const { s } = fly(
        () => idle(),
        [
          arrival.middle[0] + arrival.radius * Math.cos(angle),
          arrival.middle[1] + arrival.radius * Math.sin(angle),
        ],
        60,
      );
      expect([turn, s.outcome, s.hits]).toEqual([turn, 'arrived', 0]);
      expect(s.seconds).toBeLessThan(leg.par);
    }
    for (const x of ASIDE)
      for (const y of ASIDE) {
        const { s, time } = fly(() => idle(), [x, y], 60);
        expect([x, y, s.outcome, s.hits]).toEqual([x, y, 'arrived', 0]);
        expect(time).toBeLessThan(25);
      }
  });

  it('carries a ship that lies in the falling gas onto the small star, unless it uses its engine', () => {
    for (const from of [
      [400, 0, -20],
      [100, 0, -60],
      [-200, 0, -110],
    ] as Vec[]) {
      const hitsAfter = (thrust: boolean): number => {
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        const [x, y, z] = plus(at(HOME), from);
        Object.assign(s, { x, y, z, vx: 0, vy: 0, vz: 0, t: 5 });
        const began = s.seconds;
        while (s.hits === 0 && s.seconds - began < 10)
          momentum.stepFlight(s, { ...idle(), thrust }, DT);
        return s.hits;
      };
      expect([from, hitsAfter(false), hitsAfter(true)]).toEqual([from, 1, 0]);
    }
  });

  it('brings back whoever misses the gate, as far as 1,500 cu to the side', () => {
    const [nx, , nz] = gate.normal!;
    const right: Vec = unit([nz, 0, -nx]);
    for (const off of [250, 500, 1000, 1500])
      for (const side of [right, plus([0, 0, 0], right, -1), [0, 1, 0], [0, -1, 0]] as Vec[]) {
        const from = plus(plus(at(gate), side, off), gate.normal as Vec, 50);
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        Object.assign(s, { x: from[0], y: from[1], z: from[2], t: 10, charge: 1.2 });
        Object.assign(s, { vx: 300 * nx, vz: 300 * nz });
        s.gateTaken.fill(1);
        const began = s.seconds;
        while (s.outcome === null && s.seconds - began < 20) momentum.stepFlight(s, idle(), DT);
        expect([off, s.outcome, s.hits]).toEqual([off, 'arrived', 0]);
      }
  });

  it('is a quarter quicker along the buoys for whoever holds the trigger', () => {
    const stops = leg.guide.map((p) => ({ ...p, speed: 600 }));
    const flown = fly(linePilot({ delay: 0.5, room: 150, stops }));
    expect(flown.s.hits).toBe(0);
    expect(flown.time).toBeLessThan(0.75 * fly(() => idle()).time);
  });

  it('lets everybody arrive, from the first flight on', { timeout: SLOW }, () => {
    const pilots = [
      () => firstTimer(),
      () => firstTimer('stall'),
      casualPilot,
      () => carefulPilot({ dodges: false }),
      slingerPilot,
    ];
    for (const make of pilots) {
      const flights = ASIDE.flatMap((x) => ASIDE.map((y) => fly(make(), [x, y])));
      expect(flights.map(({ s }) => s.outcome)).toEqual(flights.map(() => 'arrived'));
      expect(middle(flights.map(({ s }) => s.hits))).toBeLessThanOrEqual(1);
      expect(middle(flights.map(({ time }) => time))).toBeLessThan(leg.par);
    }
  });

  it('is flown by four of ours, each clearly quicker than the last', { timeout: SLOW }, () => {
    const { cadet, pilot, ace, legend } = pairLines();
    const flights = [cadet, pilot, ace, legend].map((line) => fly(linePilot(line)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    flights.slice(1).forEach(({ time }, i) => {
      expect(time).toBeLessThan(0.93 * flights[i]!.time);
    });
  });
});
