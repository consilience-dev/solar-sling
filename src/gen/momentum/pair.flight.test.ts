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

/** The quickest way of ours, and the one that wins the voyage: closer to the small star, for more light. */
const quick = () => linePilot(pairLines().legend);
const close = () => linePilot(pairRaceLines().legend);

/**
 * What a hand does by the clock and nothing else, s: the trigger from the start, straight on. Let go. The nose round to the
 * right. The sling held, and the trigger with it, to the end. A lean is a short push of the stick on the way in, s: to the
 * right, and down for less.
 */
const HAND = { burn: 5.85, flip: 7.45, turn: 0.67, sling: 7.9, hold: 1, lean: 0, down: 0 };
const LEAN_AT = 1;
const LEAN = { ...HAND, lean: 0.1, down: 0.04 };
/** So far that it scrapes along the star. */
const TOUCH = { ...HAND, lean: 0.2, down: 0.2 };
const byHand =
  (keys = HAND): momentum.Pilot =>
  ({ seconds: t }) => ({
    ...idle(),
    thrust: t < keys.burn || t >= keys.sling,
    yaw:
      (t >= keys.flip && t < keys.flip + keys.turn) || (t >= LEAN_AT && t < LEAN_AT + keys.lean)
        ? 1
        : 0,
    pitch: t >= LEAN_AT && t < LEAN_AT + keys.down ? -1 : 0,
    sling: t >= keys.sling && t < keys.sling + keys.hold,
  });
const trigger = (): momentum.FlightInput => ({ ...idle(), thrust: true });

function fly(pilot: momentum.Pilot, [x, y]: [number, number] = [0, 0], most = 120) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
  Object.assign(s, { x: s.x + x, y: s.y + y });
  const star: Vec = [0, 0, 0];
  let open = Number.POSITIVE_INFINITY;
  const near = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  while (s.outcome === null && s.seconds < most) {
    momentum.stepFlight(s, pilot(s), DT);
    if (s.gateTaken[0]) open = Math.min(open, s.seconds);
    // The large star is drawn out toward the small one, and is made of several balls.
    rocks.forEach((rock, k) => {
      const i = rock.of ?? k;
      if (i > 1) return;
      near[i] = Math.min(
        near[i]!,
        size(plus(at(s), map.placeAt(rock, s.t, star), -1)) - rock.radius,
      );
    });
  }
  const time = s.outcome === 'arrived' ? s.seconds : most;
  return { s, near, time, open, aboard: time + crossing.secondsAboard(4, s.charge) };
}

describe('the Pair', () => {
  it('is a choice: over both stars either way, and closer to the small one is the slower race and the shorter voyage', {
    timeout: SLOW,
  }, () => {
    const [first, second] = [fly(quick()), fly(close())];
    for (const { s, near } of [first, second]) {
      expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
      expect(near[0]).toBeLessThan(400);
      expect(near[1]).toBeLessThan(400);
    }
    expect(second.near[0]).toBeLessThan(100);
    // Not so far apart that the slower one is out of the question.
    expect(second.time).toBeGreaterThan(1.03 * first.time);
    expect(second.time).toBeLessThan(1.4 * first.time);
    expect(second.aboard).toBeLessThan(first.aboard - 1.5);
    expect(second.s.charge).toBeGreaterThan(1.5 * first.s.charge);
  });

  it('is flown by hand: straight on, round, and through a gate that is open a second before', () => {
    const { s, time, open } = fly(byHand(), [0, 0], 30);
    expect(s).toMatchObject({ outcome: 'arrived', hits: 0, slings: 1 });
    expect(time).toBeLessThan(12.5);
    expect(open).toBeLessThan(time - 1);
  });

  it('forgives a hand: every key a tenth of a second off, the turn by 15°, and the sling held long or short', {
    timeout: SLOW,
  }, () => {
    const off: [keyof typeof HAND, number][] = [
      ...(['burn', 'flip', 'sling', 'hold'] as const).flatMap((key): [typeof key, number][] => [
        [key, 0.1],
        [key, -0.1],
      ]),
      ['turn', 0.05],
      ['turn', -0.05],
      ['hold', -0.3],
      ['hold', 0.5],
    ];
    for (const [key, by] of off) {
      const { s, time } = fly(byHand({ ...HAND, [key]: HAND[key] + by }), [0, 0], 30);
      expect([key, by, s.outcome, s.hits]).toEqual([key, by, 'arrived', 0]);
      expect(time).toBeLessThan(15);
    }
  });

  it('pays about a second for a lean to the large star, with the same swing, and costs more for a touch of it', () => {
    const [straight, lean, touch] = [HAND, LEAN, TOUCH].map((keys) =>
      fly(byHand(keys), [0, 0], 30),
    );
    expect(straight!.s).toMatchObject({ outcome: 'arrived', hits: 0 });
    expect(lean!.s).toMatchObject({ outcome: 'arrived', hits: 0 });
    expect(lean!.near[1]).toBeLessThan(200);
    expect(straight!.near[1]).toBeGreaterThan(250);
    expect(lean!.time).toBeLessThan(straight!.time - 0.9);
    // Its light is worth it after the gate too.
    expect(lean!.aboard).toBeLessThan(straight!.aboard - 0.5);
    expect(touch!.s.hits).toBeGreaterThan(0);
    expect(touch!.time).toBeGreaterThan(straight!.time + 1);
  });

  it('is where the sling pays: the same hands without it come seconds later, or not at all', () => {
    const swung = fly(byHand(), [0, 0], 30);
    expect(fly(byHand({ ...HAND, hold: 0 }), [0, 0], 30).time).toBeGreaterThan(swung.time + 2);
  });

  it('never puts a star in the way of the trigger, and brings back whoever holds nothing else', () => {
    // Past both stars and out on the far side.
    expect(Math.min(...fly(trigger, [0, 0], 10).near)).toBeGreaterThan(250);
    const { s, time } = fly(trigger, [0, 0], 30);
    expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    expect(time).toBeLessThan(25);
    // It is no way to win.
    expect(time).toBeGreaterThan(1.6 * fly(byHand(), [0, 0], 30).time);
  });

  it('gathers whoever comes out of the swing up to 300 cu and 40° off the way into the gate', {
    timeout: SLOW,
  }, () => {
    const n = gate.normal as Vec;
    const aside: Vec = [n[2], 0, -n[0]];
    let straight = 0;
    let all = 0;
    for (const back of [350, 600])
      for (const [off, up] of [
        [-300, 0],
        [-150, 200],
        [0, 0],
        [0, -200],
        [150, 200],
        [300, 0],
      ] as const)
        for (const turn of [-40, 0, 40]) {
          const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
          const [x, y, z] = plus(plus(plus(at(gate), n, -back), aside, off), [0, 1, 0], up);
          const angle = (turn * Math.PI) / 180;
          const way = plus(plus([0, 0, 0], n, 350 * Math.cos(angle)), aside, 350 * Math.sin(angle));
          Object.assign(s, { x, y, z, vx: way[0], vy: 0, vz: way[2], t: 10, charge: 1.1 });
          s.gateTaken.fill(1);
          const began = s.seconds;
          while (s.outcome === null && s.seconds - began < 20) momentum.stepFlight(s, idle(), DT);
          expect([back, off, up, turn, s.outcome]).toEqual([back, off, up, turn, 'arrived']);
          all++;
          if (s.seconds - began < 4) straight++;
        }
    expect(straight / all).toBeGreaterThan(0.55);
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

  it('carries a ship that nobody flies past the stars and through the gate, from every side on offer', {
    timeout: SLOW,
  }, () => {
    // Every side that a pilot can choose, in small steps: lost ones lie close together.
    const [from, to] = arrival.sides![0]!;
    const turns: number[] = [];
    for (let turn = from; turn <= to; turn += 2) turns.push(turn);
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
      expect([turn, s.outcome, s.hits]).toEqual([turn, 'arrived', 0]);
      expect(s.seconds).toBeLessThan(40);
    }
    for (const x of ASIDE)
      for (const y of ASIDE) {
        const { s, time } = fly(() => idle(), [x, y], 60);
        expect([x, y, s.outcome, s.hits]).toEqual([x, y, 'arrived', 0]);
        expect(time).toBeLessThan(35);
      }
  });

  it('carries a ship that lies in the falling gas onto the small star, unless it turns aside and uses its engine', () => {
    for (const from of [
      [10, 0, -401],
      [-48, 0, -110],
      [-125, 0, 191],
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
    const left: Vec = unit([nz, 0, -nx]);
    const cases: [off: number, side: Vec][] = [250, 500].flatMap((off) =>
      ([left, plus([0, 0, 0], left, -1), [0, 1, 0], [0, -1, 0]] as Vec[]).map(
        (side): [number, Vec] => [off, side],
      ),
    );
    for (const [off, side] of [...cases, [1000, plus([0, 0, 0], left, -1)] as [number, Vec]]) {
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
      // Who points at the star itself touches it, and with the stall in hand comes round for a second touch.
      expect(middle(flights.map(({ s }) => s.hits))).toBeLessThanOrEqual(2);
      // Par is quicker than a ship that nobody flies, so a careful pilot does not beat it at first.
      expect(middle(flights.map(({ time }) => time))).toBeLessThan(1.1 * leg.par);
    }
    expect(fly(() => idle()).time).toBeGreaterThan(leg.par);
  });

  it('is flown by four of ours, each clearly quicker than the last', { timeout: SLOW }, () => {
    const { cadet, pilot, ace, legend } = pairLines();
    const flights = [cadet, pilot, ace, legend].map((line) => fly(linePilot(line)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    flights.slice(1).forEach(({ time }, i) => {
      expect(time).toBeLessThan(0.93 * flights[i]!.time);
    });
  });

  it('is flown by the same four in a race of systems, with even steps between them on the voyage', {
    timeout: SLOW,
  }, () => {
    const race = pairRaceLines();
    const flights = [race.cadet, race.pilot, race.ace, race.legend].map((l) => fly(linePilot(l)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    flights.slice(1).forEach(({ aboard }, i) => {
      // Nobody is without a rival within reach.
      expect(aboard).toBeLessThan(flights[i]!.aboard - 0.5);
      expect(aboard).toBeGreaterThan(0.82 * flights[i]!.aboard);
    });
    // Whoever earns a medal here is about as quick in a race as the one it is named after.
    const { pilot, ace, legend } = pairLines();
    expect([race.pilot, race.ace]).toEqual([pilot, ace]);
    expect(fly(linePilot(legend)).aboard).toBeLessThan(flights[2]!.aboard + 0.5);
  });
});
