import { describe, expect, it } from 'vitest';
import { DT } from '@/contracts/units';
import { crossing, map, momentum } from '@/sim';
import { makePair, pairLines, pairRaceLines } from './pair';

const SLOW = 120_000;
/** The ship as everybody flies it: it keeps its drift, and has no keel. It arrives without boosts. */
const FREE = { ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 };
const ENTRY_W = 0.8;
const ASIDE = [-40, 0, 40];

type Vec = [x: number, y: number, z: number];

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

/** A line from place to place, each as seen from the middle of the two stars, and then through the gate. */
const line = (
  out: number,
  ...by: { to: Vec; speed: number; sling?: boolean }[]
): momentum.Pilot => {
  const places = by.map(({ to, ...how }) => {
    const [x, y, z] = plus(at(HOME), to);
    return { x, y, z, ...how };
  });
  const { x, y, z } = gate;
  return linePilot({ stops: [...places, { x, y, z, speed: out }] });
};
const DIVE: Vec = [-202, 17, 297];
/** Along the large star and hard round before the small one, as our quickest flies it. */
const quick = () => linePilot(pairLines().legend);
/** Along the large star, and close to the small one for more light. */
const close = (sling = true) => line(642, { to: DIVE, speed: 608, sling });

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
  it('is a choice: past both stars either way, and closer to the small one is the slower race and the shorter voyage', {
    timeout: SLOW,
  }, () => {
    const [first, second] = [fly(quick()), fly(close())];
    expect(first.near[0]).toBeLessThan(300);
    for (const { s, near } of [first, second]) {
      expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
      expect(near[1]).toBeLessThan(300);
    }
    expect(second.near[0]).toBeLessThan(100);
    // Not so far apart that the slower one is out of the question.
    expect(second.time).toBeGreaterThan(1.05 * first.time);
    expect(second.time).toBeLessThan(1.4 * first.time);
    expect(second.aboard).toBeLessThan(first.aboard - 1.5);
    expect(second.s.charge).toBeGreaterThan(1.5 * first.s.charge);
  });

  it('is where the sling pays: without it the dive at the small star goes wrong', {
    timeout: SLOW,
  }, () => {
    const swung = fly(close());
    expect(swung.s.slings).toBe(1);
    const plain = fly(close(false), [0, 0], 40);
    expect(plain.time + 3 * plain.s.hits).toBeGreaterThan(swung.time + 1.5);
  });

  it('keeps its gate shut for whoever flies straight at it', () => {
    const { x, y, z } = gate;
    const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
    const pilot = linePilot({ stops: [{ x, y, z, speed: 650 }] });
    let near = Number.POSITIVE_INFINITY;
    let charge = 0;
    while (s.outcome === null && s.seconds < 9) {
      momentum.stepFlight(s, pilot(s), DT);
      const far = size(plus(at(s), at(gate), -1));
      if (far < near) [near, charge] = [far, s.charge];
    }
    expect(near).toBeLessThan(gate.radius);
    expect(charge).toBeLessThan(0.8);
  });

  it('never holds a ship that burns: with the trigger alone it passes the large star above 400 cu/s', () => {
    const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
    const star: Vec = [0, 0, 0];
    while (s.z < map.placeAt(rocks[1]!, s.t, star)[2] && s.seconds < 20)
      momentum.stepFlight(s, { ...idle(), thrust: true }, DT);
    expect(size([s.vx, s.vy, s.vz])).toBeGreaterThan(400);
    expect(s.seconds).toBeLessThan(6);
    expect(s.hits).toBe(0);
  });

  it('carries a ship that nobody flies past the stars and through the gate, from every side', {
    timeout: SLOW,
  }, () => {
    // Every side in big steps, and in small ones those that a pilot can choose: the lost ones lie close together.
    const [from, to] = arrival.sides![0]!;
    const turns = Array.from({ length: 24 }, (_, i) => i * 15);
    for (let turn = from; turn <= to; turn += 3) turns.push(turn);
    for (const turn of turns) {
      const angle = (turn * Math.PI) / 180;
      const { s } = fly(
        () => idle(),
        [
          arrival.middle[0] + arrival.radius * Math.cos(angle),
          arrival.middle[1] + arrival.radius * Math.sin(angle),
        ],
        90,
      );
      // It takes long from the far sides, and may touch a star on its way, but nobody is lost.
      expect([turn, s.outcome]).toEqual([turn, 'arrived']);
      expect(s.hits).toBeLessThanOrEqual(1);
      expect(s.seconds).toBeLessThan(75);
    }
    for (const x of ASIDE)
      for (const y of ASIDE) {
        const { s, time } = fly(() => idle(), [x, y], 60);
        expect([x, y, s.outcome, s.hits]).toEqual([x, y, 'arrived', 0]);
        expect(time).toBeLessThan(leg.par);
      }
  });

  it('carries a ship that lies in the falling gas onto the small star, unless it turns aside and uses its engine', () => {
    for (const from of [
      [170, 0, -363],
      [0, 0, -120],
      [-191, 0, 125],
    ] as Vec[]) {
      const hitsAfter = (thrust: boolean): number => {
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        const [x, y, z] = plus(at(HOME), from);
        Object.assign(s, { x, y, z, vx: 0, vy: 0, vz: 0, t: 5 });
        Object.assign(s, { nose: [-1, 0, 0], right: [0, 0, 1] });
        const began = s.seconds;
        while (s.hits === 0 && s.seconds - began < 10)
          momentum.stepFlight(s, { ...idle(), thrust }, DT);
        return s.hits;
      };
      expect([from, hitsAfter(false), hitsAfter(true)]).toEqual([from, 1, 0]);
    }
  });

  it('brings back whoever misses the gate: 500 cu to any side, and 1,000 on the side away from the road', () => {
    const [nx, , nz] = gate.normal!;
    const away: Vec = unit([nz, 0, -nx]);
    const cases: [off: number, side: Vec][] = [250, 500].flatMap((off) =>
      ([away, plus([0, 0, 0], away, -1), [0, 1, 0], [0, -1, 0]] as Vec[]).map(
        (side): [number, Vec] => [off, side],
      ),
    );
    for (const [off, side] of [...cases, [1000, away] as [number, Vec]]) {
      const from = plus(plus(at(gate), side, off), gate.normal as Vec, 50);
      const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
      Object.assign(s, { x: from[0], y: from[1], z: from[2], t: 10, charge: 1.2 });
      Object.assign(s, { vx: 300 * nx, vz: 300 * nz });
      s.gateTaken.fill(1);
      const began = s.seconds;
      while (s.outcome === null && s.seconds - began < 20) momentum.stepFlight(s, idle(), DT);
      expect([off, side, s.outcome, s.hits]).toEqual([off, side, 'arrived', 0]);
    }
  });

  it('is seconds quicker along the buoys for whoever holds the trigger', () => {
    const stops = leg.guide.map((p) => ({ ...p, speed: 600 }));
    const flown = fly(linePilot({ delay: 0.5, room: 150, stops }));
    expect(flown.s.hits).toBe(0);
    // The loop behind the small star holds everybody, so the gain is all on the way there.
    expect(flown.time).toBeLessThan(0.85 * fly(() => idle()).time);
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

  it('is flown by the same four for the voyage in a race of systems: later at the gate, and sooner at the next one', {
    timeout: SLOW,
  }, () => {
    const race = pairRaceLines();
    const flights = [race.cadet, race.pilot, race.ace, race.legend].map((l) => fly(linePilot(l)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    flights.slice(1).forEach(({ aboard }, i) => {
      expect(aboard).toBeLessThan(flights[i]!.aboard - 0.5);
    });
    const { pilot, ace, legend } = pairLines();
    [pilot, ace, legend].forEach((l, i) => {
      const toGate = fly(linePilot(l));
      expect(flights[i + 1]!.time).toBeGreaterThan(toGate.time);
      expect(flights[i + 1]!.aboard).toBeLessThan(toGate.aboard - 1);
    });
  });
});
