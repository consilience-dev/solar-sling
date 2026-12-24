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
/** As the page turns the ship for somebody on a keyboard, harder than for a stick. */
const KEYS = {
  ...FREE,
  ...{ pitchTorque: 20, yawTorque: 14.7, rollTorque: 59.5 },
  ...{ pitchDamping: 16, yawDamping: 16, rollDamping: 20 },
};
/** A turn by keys, in steps: from when, and for how long to the right and up. Less than nothing is to the left and down. */
type Turn = [from: number, right: number, up: number];
/** Three turns, the trigger let go and held again, and the sling from when and for how long, in steps. */
interface Keys {
  turns: [Turn, Turn, Turn];
  off: number;
  on: number;
  sling: [from: number, long: number];
}
/** What the crew flies here, as keys. */
const CREW: Record<'pilot' | 'ace' | 'legend', Keys> = {
  // biome-ignore format: a line for each.
  pilot: { turns: [[96, 13, -1], [850, 64, -8], [1182, 4, -14]], off: 825, on: 936, sling: [923, 93] },
  // biome-ignore format: a line for each.
  ace: { turns: [[300, 7, -10], [898, 41, 43], [1090, 40, 25]], off: 734, on: 909, sling: [1057, 160] },
  // biome-ignore format: a line for each.
  legend: { turns: [[300, 9, -15], [950, 75, 5], [1155, -24, 25]], off: 590, on: 1014, sling: [1055, 145] },
};
const isIn = (step: number, from: number, long: number): boolean =>
  step >= from && step < from + Math.abs(long);
function onKeys({ turns, off, on, sling }: Keys): momentum.Pilot {
  const held = (step: number, which: 1 | 2): number =>
    turns.reduce((sum, t) => sum + (isIn(step, t[0], t[which]) ? Math.sign(t[which]) : 0), 0);
  return ({ seconds }) => {
    const step = Math.round(seconds / DT);
    return {
      ...idle(),
      yaw: held(step, 1),
      pitch: held(step, 2),
      thrust: step < off || step >= on,
      sling: isIn(step, ...sling),
    };
  };
}
/** The same keys with one of them 0.05 s early or late, or a turn or the sling 0.02 s shorter or longer. */
function slipsOf(keys: Keys): Keys[] {
  const [LATE, LONG] = [Math.round(0.05 / DT), Math.round(0.02 / DT)];
  const slip = (change: (k: Keys, way: 1 | -1) => void): Keys[] =>
    ([1, -1] as const).map((way) => {
      const k = structuredClone(keys);
      change(k, way);
      return k;
    });
  const longer = (long: number, way: number): number =>
    long && Math.sign(long) * Math.max(0, Math.abs(long) + way * LONG);
  return [
    ...slip((k, way) => {
      k.off += way * LATE;
    }),
    ...slip((k, way) => {
      k.on += way * LATE;
    }),
    ...slip((k, way) => {
      k.sling[0] += way * LATE;
    }),
    ...slip((k, way) => {
      k.sling[1] += way * LONG;
    }),
    ...[0, 1, 2].flatMap((i) => [
      ...slip((k, way) => {
        k.turns[i]![0] += way * LATE;
      }),
      ...slip((k, way) => {
        k.turns[i]![1] = longer(k.turns[i]![1], way);
      }),
      ...slip((k, way) => {
        k.turns[i]![2] = longer(k.turns[i]![2], way);
      }),
    ]),
  ];
}
const trigger = (): momentum.FlightInput => ({ ...idle(), thrust: true });

function fly(
  pilot: momentum.Pilot,
  [x, y]: [number, number] = [0, 0],
  most = 120,
  tuning: momentum.FlightTuning = FREE,
) {
  const s = momentum.createFlight(leg, ENTRY_W, { ...tuning });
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

  it('brings back whoever leans too far, burns on the wrong way past the gate, and then lets go', () => {
    const wrong = byHand({ ...HAND, lean: 0.16, down: 0.04 });
    const { s } = fly((now) => (now.seconds < 12.5 ? wrong(now) : idle()), [0, 0], 40);
    expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
  });

  it('is seconds quicker along the buoys for whoever holds the trigger', () => {
    const stops = leg.guide.map((p) => ({ ...p, speed: 600 }));
    const flown = fly(linePilot({ delay: 0.5, room: 150, stops }));
    expect(flown.s.hits).toBe(0);
    // The loop behind the small star holds everybody, so the gain is all on the way there.
    expect(flown.time).toBeLessThan(0.85 * fly(() => idle()).time);
  });

  it('hardly makes anybody brake who follows the buoys at a steady speed', {
    timeout: SLOW,
  }, () => {
    const stops = leg.guide.map((p) => ({ ...p, speed: 200 }));
    for (const x of [-40, 0, 40])
      for (const y of [-40, 0, 40]) {
        const pilot = linePilot({ delay: 0.25, room: 150, stops });
        const s = momentum.createFlight(leg, ENTRY_W, { ...FREE });
        s.x += x;
        s.y += y;
        let braked = 0;
        while (s.outcome === null && s.seconds < 60) {
          momentum.stepFlight(s, pilot(s), DT);
          if (s.thrusting && s.push[0] * s.vx + s.push[1] * s.vy + s.push[2] * s.vz < 0)
            braked += DT;
        }
        expect([x, y, s.outcome, s.hits]).toEqual([x, y, 'arrived', 0]);
        // Along the middle of the gas, as up to version 7, it was 0.108.
        expect(braked / s.seconds).toBeLessThan(0.09);
      }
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

  it('is flown by four of ours, who dare to go closer and closer, with even steps between them', {
    timeout: SLOW,
  }, () => {
    const { cadet, pilot, ace, legend } = pairLines();
    const flights = [cadet, pilot, ace, legend].map((line) => fly(linePilot(line)));
    for (const { s } of flights) expect(s).toMatchObject({ outcome: 'arrived', hits: 0 });
    flights.slice(1).forEach(({ time, aboard }, i) => {
      const last = flights[i]!;
      expect(time).toBeLessThan(last.time);
      expect(aboard).toBeLessThan(last.aboard - 1.5);
      // Nobody is without a rival within reach.
      expect(aboard).toBeGreaterThan(0.82 * last.aboard);
    });
    const depths = flights.slice(1).map(({ near }) => near[0]!);
    expect(depths).toEqual(depths.toSorted((a, b) => b - a));
  });

  it.each(['pilot', 'ace', 'legend'] as const)(
    'has a line for the %s that a hand can press, and that forgives it one slip',
    { timeout: SLOW },
    (who) => {
      const byKeys = (keys: Keys) => fly(onKeys(keys), [0, 0], 20, KEYS);
      const pressed = byKeys(CREW[who]);
      const flown = fly(linePilot(pairLines()[who]));
      expect(pressed.s).toMatchObject({ outcome: 'arrived', hits: 0 });
      expect(Math.abs(pressed.aboard - flown.aboard)).toBeLessThan(0.3);
      expect(flown.s.slings).toBe(1);
      // It goes well inside the ring of the gate, so a small change does not send it round again.
      for (const x of [-8, 8])
        expect(Math.abs(fly(linePilot(pairLines()[who]), [x, 0]).time - flown.time)).toBeLessThan(
          0.3,
        );
      for (const [i, keys] of slipsOf(CREW[who]).entries()) {
        const { s, aboard } = byKeys(keys);
        expect([i, s.outcome, s.hits]).toEqual([i, 'arrived', 0]);
        expect(aboard).toBeLessThan(1.1 * pressed.aboard);
      }
    },
  );

  it('has its Legend within 1.3 radii of the small star, where the deep road pays', () => {
    const { near, aboard } = fly(linePilot(pairLines().legend));
    expect(near[0]!).toBeLessThan(0.3 * rocks[0]!.radius);
    expect(aboard).toBeLessThan(23.3);
  });
});
