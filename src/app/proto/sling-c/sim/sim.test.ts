import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DT, ShipMode } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { boardKnobs, slingSystem } from '../systems';
import { difficultyOf, TUNING } from '../tuning';
import type { ProtoEvent, ProtoInput, ProtoState, ProtoSystem, RunState } from '../types';
import {
  cloneState,
  copyState,
  enterSystem,
  fixtureSystem,
  leaveSystem,
  newRun,
  predict,
  starGains,
  starsNow,
  step,
} from '.';
import { flySystem, type Pilot } from './pilots';

const IDLE: ProtoInput = { hold: false, boost: false, steer: 0 };
const HOLD: ProtoInput = { ...IDLE, hold: true };
/** Presses boost anew every other tick. */
const mash = (base: ProtoInput) => (s: ProtoState) => ({ ...base, boost: s.tick % 2 === 0 });

/** A run that has reached the systems with everything in them: rocks, fuel, steering and boost. */
const later = (change: Partial<RunState> = {}): RunState => ({
  ...newRun(),
  system: 3,
  fuel: 60,
  boost: 3,
  ...change,
});

type Kind = ProtoEvent['type'];
type Of<K extends Kind> = Extract<ProtoEvent, { type: K }>;

/** Steps until `stop` or `seconds` are over. Returns what happened. */
function play(
  s: ProtoState,
  input: ProtoInput | ((s: ProtoState) => ProtoInput),
  seconds: number,
  stop: (s: ProtoState) => boolean = () => false,
): ProtoEvent[] {
  const seen: ProtoEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT) && s.outcome === null; i++) {
    step(s, typeof input === 'function' ? input(s) : input);
    seen.push(...s.log);
    if (stop(s)) break;
  }
  return seen;
}
const only = <K extends Kind>(events: ProtoEvent[], type: K): Of<K>[] =>
  events.filter((e): e is Of<K> => e.type === type);
const held = (s: ProtoState) => s.mode === ShipMode.Tethered;

/** A ship that has just taken hold of the first planet. */
function grabbed(
  w: number = TUNING.speed.startW,
  system = fixtureSystem(0),
  run = newRun(),
): ProtoState {
  const s = enterSystem(system, { ...run, w });
  play(s, HOLD, 5, held);
  expect(held(s)).toBe(true);
  return s;
}

/** Only one thing in space: a planet, a hot star or nothing. */
function alone(change: (system: ProtoSystem) => void): ProtoSystem {
  const system = structuredClone(fixtureSystem(0));
  system.spec.pickups = [];
  change(system);
  return system;
}
const empty = alone(({ spec, bodies }) => {
  spec.bodies = [];
  bodies.length = 0;
});

describe('the hold', () => {
  it('goes white, gold and red at the same real times at every speed, and then snaps', () => {
    for (const w of [0.31, 1.5, 3, 4.6]) {
      const s = grabbed(w);
      const t0 = s.tick - 1;
      const { length } = s.hold;
      const times: Record<string, number> = {};
      while (held(s)) {
        step(s, HOLD);
        for (const e of s.log) times[e.type === 'stage' ? e.stage : e.type] = (s.tick - t0) * DT;
      }
      expect(times.gold).toBeCloseTo(0.7, 2);
      expect(times.red).toBeCloseTo(1.4, 2);
      expect(times.max).toBeCloseTo(1.8, 2);
      expect(times.snap).toBeCloseTo(length, 1);
      expect(length).toBeGreaterThan(2.1);
      expect(length).toBeLessThan(2.7);
    }
  });

  it('promises a speed that never falls and pays exactly that inside the window', () => {
    const s = grabbed();
    let last = 0;
    let seen = 0;
    while (held(s)) {
      expect(s.hold.promise).toBeGreaterThanOrEqual(last);
      last = s.hold.promise;
      const trial = cloneState(s);
      const [out] = only(play(trial, IDLE, DT), 'release');
      // A release may turn out green a moment before it shows. It never pays less than shown.
      expect(out!.to).toBeGreaterThan(s.hold.pays - 1e-12);
      expect(out!.to).toBeLessThan(s.hold.promise + 1e-12);
      expect(out!.to).toBeGreaterThanOrEqual(out!.from);
      // The drawn window covers the ship exactly when a release pays in full.
      const off = Math.abs(wrapPi(s.tAngle - s.hold.windowAngle));
      if (Math.abs(off - TUNING.window.half) > 1e-9) {
        expect(off < TUNING.window.half).toBe(s.hold.inWindow);
      }
      if (s.hold.inWindow) {
        seen++;
        expect(out!.to).toBeCloseTo(s.hold.promise, 12);
      }
      step(s, HOLD);
    }
    expect(seen).toBeGreaterThan(20);
    expect(last - 0.31).toBeCloseTo(0.22, 9);
  });

  it('takes 30% of light speed to half of it with one MAX sling', () => {
    const s = grabbed();
    const log = play(
      s,
      (q) => (q.hold.time > 1.8 && q.hold.inWindow ? IDLE : HOLD),
      3,
      (q) => !held(q),
    );
    expect(only(log, 'release')[0]).toMatchObject({ max: true, inWindow: true, stage: 'red' });
    expect(Math.tanh(s.w)).toBeGreaterThan(0.48);
  });

  it('pays 30% on the far side of the window', () => {
    const s = grabbed();
    let least = 1;
    while (held(s)) {
      if (s.hold.time > 1.8) {
        const gain = (s.hold.pays - s.tWIn) / (s.hold.promise - s.tWIn);
        least = Math.min(least, gain);
      }
      step(s, HOLD);
    }
    expect(least).toBeCloseTo(0.3, 2);
  });

  it('spins at most 1.25 turns a second, passes the window at MAX for 0.2 s, and snaps right after', () => {
    for (const w of [0.31, 2, 4.9]) {
      const s = grabbed(w);
      let both = 0;
      let after = 0;
      let last = s.tAngle;
      while (held(s)) {
        step(s, HOLD);
        if (!held(s)) break;
        const turn = Math.abs(wrapPi(s.tAngle - last)) / (2 * Math.PI);
        last = s.tAngle;
        expect(turn / DT).toBeLessThan(1.25 + 1e-9);
        if (s.hold.full && s.hold.inWindow) {
          both += DT;
          after = 0;
        } else after += DT;
      }
      expect(both).toBeGreaterThan(0.2 - 1e-9);
      expect(after).toBeLessThan(0.15);
    }
  });

  it('loses the whole promise when it snaps, and cannot grab for half a second', () => {
    const s = grabbed();
    const [snap] = only(
      play(s, HOLD, 3, (q) => !held(q)),
      'snap',
    );
    expect(snap!.lost).toBeCloseTo(0.22, 9);
    expect(s.w).toBeCloseTo(0.31, 12);
    expect(s.stun).toBeGreaterThan(0.49);
    // Pressing again and again does nothing until then.
    play(s, (q) => ({ ...IDLE, hold: q.tick % 2 === 0 }), 0.45);
    expect(held(s)).toBe(false);
  });

  it('pays once for each body, and then only turns the ship', () => {
    const s = grabbed();
    s.used[s.tBody] = 1;
    s.hold.used = true;
    play(s, HOLD, 2);
    expect(s.hold.promise).toBe(s.tWIn);
    play(s, IDLE, DT);
    expect(s.w).toBe(s.tWIn);
  });

  it('lets the ship leave the ring before it can hold the same world again', () => {
    const s = grabbed();
    const body = s.tBody;
    const { ringRadius } = s.spec.bodies[body]!.anchor!;
    const [x, y] = [s.x - s.tRadius * Math.cos(s.tAngle), s.y - s.tRadius * Math.sin(s.tAngle)];
    play(s, HOLD, 1);
    play(s, IDLE, DT);
    // The button is down again at once: nothing happens while the ship is still inside the ring.
    let inside = 0;
    while (Math.hypot(s.x - x, s.y - y) < ringRadius - 1) {
      step(s, HOLD);
      expect(held(s) && s.tBody === body).toBe(false);
      inside++;
    }
    expect(inside * DT).toBeGreaterThan(TUNING.hold.cooldown);
  });

  it('takes a boost into the promise and jumps 0.3 s ahead, toward the snap too', () => {
    const s = grabbed(0.31, fixtureSystem(0), later());
    play(s, HOLD, 0.5);
    const t0 = s.tick - Math.round(s.hold.time / DT);
    const { promise, time } = s.hold;
    const [boost] = only(play(s, { ...HOLD, boost: true }, DT), 'boost');
    expect(boost).toMatchObject({ onLine: true, left: 2 });
    expect(s.hold.left).toBeCloseTo(s.hold.snapAt - s.hold.time, 9);
    const { length } = s.hold;
    expect(boost!.dw).toBeGreaterThan(0.05);
    expect(boost!.dw).toBeLessThan(0.075);
    expect(s.hold.time).toBeCloseTo(time + 0.3 + DT, 9);
    expect(s.hold.promise).toBeGreaterThan(promise + boost!.dw);
    expect(s.w).toBeCloseTo(0.31, 12);
    // Held down it fires once. Lost with the rest on a snap.
    play(s, { ...HOLD, boost: true }, 3, (q) => !held(q));
    expect((s.tick - t0) * DT).toBeCloseTo(length, 1);
    expect(s.res.boost).toBe(2);
    expect(s.w).toBeCloseTo(0.31, 12);
  });

  it('pays a lesson in full, wherever the ship is', () => {
    const s = grabbed();
    play(s, HOLD, 0.3);
    const tangent = s.bearing;
    const [out] = only(play(s, { ...IDLE, payInFull: true }, DT), 'release');
    expect(out).toMatchObject({ max: true, inWindow: true });
    expect(out!.to).toBeCloseTo(0.53, 9);
    expect(Math.abs(wrapPi(s.bearing - tangent))).toBeLessThanOrEqual(difficultyOf(0).bend);
  });

  it('stays clear of the hot zone of the body it holds', () => {
    const system = alone(({ spec }) => {
      spec.bodies = spec.bodies.slice(0, 1);
    });
    const s = enterSystem({ ...system, entry: { offset: -55, bearing: 0 } }, newRun());
    const log = play(s, HOLD, 12, (q) => q.stun > 0);
    expect(only(log, 'snap')).toHaveLength(1);
    expect(only(log, 'hit')).toHaveLength(0);
  });
});

describe('boost and fuel, with the engine on', () => {
  beforeEach(() => {
    TUNING.pure = false;
  });
  afterEach(() => {
    TUNING.pure = true;
  });

  it('a boost off the line is a kick of 0.05', () => {
    const s = enterSystem(empty, later());
    const log = play(s, mash(IDLE), 1);
    expect(only(log, 'boost').map((e) => e.left)).toEqual([2, 1, 0]);
    expect(s.w).toBeCloseTo(0.31 + 0.15, 9);
  });

  it('a sideways push turns a fast ship less, and burns fuel by the second', () => {
    for (const [w, quarter] of [
      [0.31, 1.2],
      [1.47, 7.9],
      [2.65, 27],
    ] as const) {
      const s = enterSystem(empty, later({ w }));
      play(s, { ...IDLE, steer: 1 }, 0.5);
      const seconds = (0.5 * Math.PI) / 2 / wrapPi(s.bearing - empty.entry.bearing);
      expect(seconds / quarter).toBeCloseTo(1, 1);
      expect(s.res.fuel).toBeCloseTo(58, 9);
    }
  });

  it('an empty tank does not steer', () => {
    const s = enterSystem(empty, later({ fuel: 1 }));
    expect(only(play(s, { ...IDLE, steer: 1 }, 0.3), 'fuelEmpty')).toHaveLength(1);
    const { bearing } = s;
    expect(play(s, { ...IDLE, steer: 1 }, 1)).toEqual([]);
    expect(s.bearing).toBe(bearing);
  });

  it('is off to start with: nobody steers, and no fuel lies about', () => {
    TUNING.pure = true;
    const s = enterSystem(empty, later());
    play(s, { ...IDLE, steer: 1 }, 1);
    expect(s.bearing).toBe(empty.entry.bearing);
    expect(s.res.fuel).toBe(60);
    const lies = () =>
      [0, 1, 2, 3].map((i) => boardKnobs(i)).map(({ fuel, boost }) => [fuel, boost]);
    expect(lies()).toEqual([
      [0, 0],
      [0, 0],
      [0, 2],
      [0, 2],
    ]);
    TUNING.pure = false;
    expect(lies()).toEqual([
      [0, 0],
      [0, 0],
      [12, 0],
      [12, 2],
    ]);
  });

  it('steers from the home system on, and has boost only from orbs', () => {
    expect(newRun()).toMatchObject({ fuel: 60, boost: 0 });
    const s = enterSystem(empty, newRun());
    play(s, { ...IDLE, steer: 1 }, 0.5);
    expect(s.bearing).toBeGreaterThan(empty.entry.bearing + 0.5);
    const systems = [0, 1, 2, 3].map((system) =>
      enterSystem(empty, { ...newRun(), system, fuel: 7, boost: 2 }),
    );
    expect(systems.map((q) => q.res.fuel)).toEqual([60, 7, 7, 7]);
    expect(systems.map((q) => q.res.boost)).toEqual([0, 0, 2, 2]);
  });

  it('leaves an orb where it is while there is no room for it, and says so once', () => {
    for (const kind of ['boost', 'fuel'] as const) {
      const system = alone(({ spec, bodies }) => {
        spec.bodies = [];
        bodies.length = 0;
        spec.pickups = [
          { id: 0, kind, amount: 1, body: -1, r: 200, angle0: -Math.PI / 2, angVel: 0 },
        ];
      });
      system.entry = { offset: 0, bearing: 0 };
      const full = enterSystem(system, later({ fuel: 100 }));
      const log = play(full, IDLE, 6);
      expect(only(log, 'pickup')).toEqual([]);
      expect(only(log, 'full')).toMatchObject([{ kind, id: 0 }]);
      expect(full.pickupTaken[0]).toBe(0);
    }
  });

  it('pickups give what the system says, up to what fits', () => {
    for (const [kind, amount, added] of [
      ['fuel', 12, 12],
      ['fuel', 60, 40],
      ['boost', 1, 1],
    ] as const) {
      const system = alone(({ spec, bodies }) => {
        spec.bodies = [];
        bodies.length = 0;
        spec.pickups = [{ id: 0, kind, amount, body: -1, r: 200, angle0: -Math.PI / 2, angVel: 0 }];
      });
      const s = enterSystem({ ...system, entry: { offset: 0, bearing: 0 } }, later({ boost: 1 }));
      const total = (kind === 'fuel' ? 60 : 1) + added;
      expect(only(play(s, IDLE, 6), 'pickup')).toMatchObject([{ kind, added, total }]);
    }
  });
});

describe('in the real systems', () => {
  /** Holds every body once at 30, 60, 90 and 99% of light speed, grabbed from below. */
  const holds = [slingSystem(0, 0), slingSystem(1, 3), slingSystem(2, 8)].flatMap((system) =>
    system.bodies.flatMap((extra, body) =>
      extra === null || extra.value <= 0
        ? []
        : [0.31, 0.69, 1.47, 2.65].map((w) => {
            const open = { ...system, spec: { ...system.spec, hazards: [] } };
            const s = enterSystem(open, { ...newRun(), w });
            const { x, y } = bodyState(s.spec, body, 0, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
            const ring = s.spec.bodies[body]!.anchor!.ringRadius;
            Object.assign(s, { x: x + ring * 0.6, y: y - ring * 0.7, bearing: 0 });
            step(s, HOLD);
            expect(s.tBody).toBe(body);
            return s;
          }),
    ),
  );

  it('MAX meets the window for 0.2 s in every hold, and the snap follows right after', () => {
    expect(holds.length).toBeGreaterThan(60);
    for (const start of holds) {
      const s = cloneState(start);
      let both = 0;
      let after = 0;
      const log = play(s, HOLD, 4, (q) => {
        if (!held(q)) return true;
        if (q.hold.full && q.hold.inWindow) {
          both += DT;
          after = 0;
        } else after += DT;
        return false;
      });
      if (only(log, 'hit').length > 0) continue; // another body came in the way
      expect(both).toBeGreaterThan(0.2 - DT);
      // A green that has just come up holds the snap back.
      expect(after).toBeLessThan(0.15 + TUNING.green.least);
    }
  });

  it('a green lasts long enough to be met', () => {
    for (const state of holds) {
      const s = cloneState(state);
      let lasted = 0;
      while (held(s)) {
        step(s, HOLD);
        if (held(s) && s.hold.leadsTo !== null) lasted += DT;
        else {
          if (lasted > 0) expect(lasted).toBeGreaterThan(TUNING.green.least - DT / 2);
          lasted = 0;
        }
      }
    }
  });

  it('green pays the full promise and leads into that ring or the gate without steering', () => {
    let tried = 0;
    for (const start of holds) {
      const s = cloneState(start);
      for (let i = 0; i < 400 && held(s); i++) {
        const { leadsTo, promise } = s.hold;
        if (leadsTo !== null && i % 40 === 0) {
          tried++;
          const trial = cloneState(s);
          const [out] = only(play(trial, IDLE, DT), 'release');
          expect(out!.to).toBe(promise);
          const log = play(trial, IDLE, 12, (q) => {
            if (typeof leadsTo !== 'number') return false;
            const b = bodyState(q.spec, leadsTo, q.t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
            return Math.hypot(q.x - b.x, q.y - b.y) < q.spec.bodies[leadsTo]!.anchor!.ringRadius;
          });
          expect(only(log, 'hit')).toEqual([]);
          if (leadsTo === 'gate') expect(trial.outcome).toBe('exited');
          else expect(trial.outcome).toBeNull();
        }
        step(s, HOLD);
      }
    }
    expect(tried).toBeGreaterThan(100);
  });

  it('a green comes at MAX in every hold before the line snaps, whatever is used up', () => {
    // Only the snap itself is left to a pilot that waits. Found by flying: seed, system, and what has paid.
    for (let seed = 1; seed <= 6; seed++) {
      for (const i of [1, 3]) {
        const system = slingSystem(i, seed);
        system.spec.hazards = [];
        system.bodies.forEach((extra, body) => {
          if (extra === null) return;
          const s = enterSystem(system, { ...newRun(), system: i, w: 3 });
          system.bodies.forEach((_, other) => {
            s.used[other] = other % 3 === seed % 3 ? 0 : 1;
          });
          const { x, y } = bodyState(s.spec, body, 0, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
          const ring = s.spec.bodies[body]!.anchor!.ringRadius;
          Object.assign(s, { x: x + ring * 0.6, y: y - ring * 0.7, bearing: 0 });
          play(s, HOLD, 8, (q) => !held(q) || q.hold.hadGreen);
          expect(held(s), `seed ${seed}, system ${i}, body ${body}`).toBe(true);
        });
      }
    }
  });

  it('green never leads into anything, from its first moment on', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let run = newRun();
      for (let i = 0; i < 4; i++) {
        const s = enterSystem(slingSystem(i, seed), run);
        const log = play(
          s,
          (q) => ({ ...IDLE, hold: !(held(q) && q.hold.full && q.hold.leadsTo !== null) }),
          90,
        );
        expect(only(log, 'hit'), `system ${i}, seed ${seed}`).toEqual([]);
        expect(s.outcome).toBe('exited');
        run = leaveSystem(s);
      }
    }
  });

  it('a player who follows green comes through the first systems unhurt', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let run = newRun();
      for (let i = 0; i < 3; i++) {
        const flight = flySystem(slingSystem(i, seed), run, 'green', () => 0.5);
        expect(flight).toMatchObject({ outcome: 'exited', hits: [] });
        run = flight.run;
      }
    }
  });
});

describe('green', () => {
  it('means full pay and a free way to the next ring or the gate', () => {
    let green = 0;
    for (const index of [0, 1]) {
      const s = enterSystem(fixtureSystem(index), newRun());
      play(s, HOLD, 5, held);
      for (let hold = 0; hold < 4 && s.outcome === null; hold++) {
        let next: ProtoState | null = null;
        while (held(s)) {
          const { leadsTo, pays, promise } = s.hold;
          if (leadsTo !== null) {
            green++;
            expect(pays).toBe(promise);
            if (green % 5 === 0) {
              const trial = cloneState(s);
              const log = play(trial, IDLE, DT);
              log.push(...play(trial, leadsTo === 'gate' ? IDLE : HOLD, 8, held));
              expect(only(log, 'hit')).toEqual([]);
              if (leadsTo === 'gate') expect(trial.outcome).toBe('exited');
              // The button is held all the way, so the edge of another ring may catch the ship first.
              else expect(s.used[trial.tBody]).toBe(0);
              next = trial;
            }
          }
          step(s, HOLD);
        }
        if (next === null) break;
        copyState(s, next);
      }
    }
    expect(green).toBeGreaterThan(100);
  });
});

describe('getting hit', () => {
  const wall = (safe: boolean) => {
    const system = alone(({ spec }) => {
      spec.bodies = spec.bodies.slice(0, 1);
    });
    return { ...system, safe, entry: { offset: 0, bearing: 0 } };
  };

  it('costs a pip and 0.2, bounces, and nothing hits again for 1.5 s', () => {
    const s = enterSystem(wall(false), { ...newRun(), w: 1 });
    const [hit] = only(
      play(s, IDLE, 9, (q) => q.invuln > 0),
      'hit',
    );
    expect(hit).toMatchObject({ cause: 'hot', from: 1, to: 0.8, hull: 3 });
    expect(Math.cos(s.bearing)).toBeLessThan(-0.99);
    expect(s.invuln).toBe(1.5);
  });

  it('costs only speed in the home system, and never brings the ship below 0.2', () => {
    const s = enterSystem(wall(true), newRun());
    const [hit] = only(
      play(s, IDLE, 20, (q) => q.invuln > 0),
      'hit',
    );
    expect(hit).toMatchObject({ to: 0.2, hull: 4 });
  });

  it('is a wreck at the last pip, and the same system can be flown again as it was entered', () => {
    const s = enterSystem(wall(false), { ...newRun(), system: 1, w: 0.9, hull: 1 });
    expect(only(play(s, IDLE, 20), 'over')).toHaveLength(1);
    expect(s.outcome).toBe('destroyed');
    const again = leaveSystem(s);
    expect(again).toMatchObject({ system: 1, w: 0.9, hull: 2, wrecks: 1, stars: [] });
    const strong = enterSystem(wall(false), { ...newRun(), system: 1, hull: 3 });
    strong.res.hull = 1;
    play(strong, IDLE, 20);
    expect(leaveSystem(strong)).toMatchObject({ hull: 3, wrecks: 1 });
    expect(again.seconds).toBeCloseTo(s.tick * DT, 9);
  });
});

describe('the rim and the gate', () => {
  const away = (bearing: number): ProtoSystem => ({
    ...empty,
    best: 1,
    entry: { offset: 0, bearing },
    gate: { bearing: 0, half: 0.35, name: 'Next' },
  });

  it('lets the ship out through the gate, with no star for flying straight', () => {
    const s = enterSystem(away(0), newRun());
    const log = play(s, IDLE, 40);
    expect(s.outcome).toBe('exited');
    expect(only(log, 'gate')).toEqual([{ type: 'gate', stars: 0, from: 0.31, to: 0.31 }]);
    expect(leaveSystem(s)).toMatchObject({ system: 1, stars: [0], w: 0.31, fuel: 60 });
  });

  it('is a wall everywhere else: a pip, 0.2, and back in', () => {
    for (const w of [0.4, 1, 5]) {
      for (const bearing of [-1.4, 0.9, 1.5]) {
        const s = enterSystem(away(bearing), { ...newRun(), system: 1, w });
        const [hit] = only(play({ ...s, system: { ...s.system, safe: false } }, IDLE, 40), 'hit');
        expect(hit).toMatchObject({ cause: 'wall', body: -1, from: w, hull: 3 });
        expect(hit!.to).toBeCloseTo(w - 0.2, 9);
        expect(Math.hypot(hit!.x, hit!.y)).toBeCloseTo(s.spec.radius, 6);
      }
    }
  });

  it('throws the ship toward a ring that still pays, so that nobody is stuck', () => {
    for (let k = 0; k < 24; k++) {
      const bearing = (k / 24) * 2 * Math.PI;
      const s = enterSystem(fixtureSystem(0), newRun());
      s.x = 0.99 * s.spec.radius * Math.sin(bearing);
      s.y = 0.99 * s.spec.radius * Math.cos(bearing);
      s.bearing = bearing + 0.5;
      const log = play(s, IDLE, 2, (q) => q.log.length > 0);
      if (s.outcome === 'exited') continue;
      expect(only(log, 'hit')).toMatchObject([{ cause: 'wall', hull: 4 }]);
      const next = play(s, HOLD, 40, (q) => held(q) || q.log.some((e) => e.type === 'hit'));
      expect(next.map((e) => e.type)).toEqual(['grab']);
    }
  });

  it('gives stars for shares of what the best way pays, and three only for a clean flight', () => {
    const s = enterSystem({ ...empty, best: 1.2 }, newRun());
    const gains = starGains(s);
    const { starShares } = difficultyOf(0);
    expect(gains).toEqual(starShares.map((share) => share * 1.2));
    const stars = (hits: number) =>
      [0, ...gains].map((d) => starsNow({ ...s, hits, w: s.wEntry + d }));
    expect(stars(0)).toEqual([0, 1, 2, 3]);
    expect(stars(1)).toEqual([0, 1, 2, 2]);
    // Close to the cap on speed the best way has less to give.
    expect(starGains(enterSystem({ ...empty, best: 1.2 }, { ...newRun(), w: 4.8 }))[2]).toBeCloseTo(
      0.2 * starShares[2]!,
      9,
    );
  });
});

describe('simulated players', () => {
  it('tell a good player from a casual one, and get through', () => {
    const fly = (pilot: Pilot) => {
      let r = 7;
      return flySystem(fixtureSystem(0), newRun(), pilot, () => {
        r = (r * 48271) % 2147483647;
        return r / 2147483647;
      });
    };
    const [casual, sharp] = [fly('casual'), fly('sharp')];
    for (const f of [casual, sharp]) expect(f.outcome).toBe('exited');
    expect(sharp.maxSlings).toBeGreaterThan(casual.maxSlings);
    expect(sharp.gain).toBeGreaterThan(casual.gain);
  });
});

describe('the run', () => {
  it('counts each rung once', () => {
    const s = enterSystem(empty, later({ w: 1.45 }));
    const press = { ...IDLE, boost: true };
    expect(only(play(s, press, 0.1), 'rung')).toEqual([{ type: 'rung', rung: 1 }]);
    s.w = 1.45;
    play(s, IDLE, 0.1);
    expect(only(play(s, press, 0.1), 'rung')).toEqual([]);
  });

  it('plays the same twice, also from a copy, and random players never leave the system or get stuck', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let r = seed;
      const rnd = () => {
        r = (r * 48271) % 2147483647;
        return r / 2147483647;
      };
      let input = IDLE;
      const s = enterSystem(fixtureSystem(seed % 3), later({ w: rnd() * 4.8 }));
      let copy = cloneState(s);
      for (let i = 0; i < 60 * 120 && s.outcome === null; i++) {
        if (i % 40 === 0) {
          input = { hold: rnd() < 0.6, boost: rnd() < 0.3, steer: Math.floor(rnd() * 3) - 1 };
        }
        step(s, input);
        step(copy, input);
        if (i % 500 === 0) {
          const next = cloneState(copy);
          copyState(next, copy);
          copy = next;
        }
        expect(Math.hypot(s.x, s.y)).toBeLessThanOrEqual(s.spec.radius + 3);
      }
      const strip = ({ log, ...rest }: ProtoState) => rest;
      expect(strip(copy)).toEqual(strip(s));
    }
  });

  it('predicts the straight way ahead', () => {
    const s = enterSystem(empty, newRun());
    const out = new Float32Array(20);
    expect(predict(s, 10, 12, out)).toBe(10);
    expect(Math.atan2(out[18]! - s.x, out[19]! - s.y)).toBeCloseTo(s.bearing, 4);
  });
});
