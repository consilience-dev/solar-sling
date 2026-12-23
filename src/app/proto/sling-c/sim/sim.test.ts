import { describe, expect, it } from 'vitest';
import { DT, ShipMode } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { slingSystem } from '../systems';
import { TUNING } from '../tuning';
import type { ProtoEvent, ProtoInput, ProtoState, ProtoSystem } from '../types';
import {
  cloneState,
  copyState,
  enterSystem,
  fixtureSystem,
  leaveSystem,
  newRun,
  predict,
  starsFor,
  step,
} from '.';
import { flySystem, type Pilot } from './pilots';

const IDLE: ProtoInput = { hold: false, boost: false, steer: 0 };
const HOLD: ProtoInput = { ...IDLE, hold: true };
/** Presses boost anew every other tick. */
const mash = (base: ProtoInput) => (s: ProtoState) => ({ ...base, boost: s.tick % 2 === 0 });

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
function grabbed(w: number = TUNING.speed.startW, system = fixtureSystem(0)): ProtoState {
  const s = enterSystem(system, { ...newRun(), w });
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
    const s = grabbed();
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
    expect(Math.abs(wrapPi(s.bearing - tangent))).toBeLessThanOrEqual(TUNING.green.assist);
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

describe('boost and fuel', () => {
  it('a boost off the line is a kick of 0.05, three to a system', () => {
    const s = enterSystem(empty, newRun());
    const log = play(s, mash(IDLE), 1);
    expect(only(log, 'boost').map((e) => e.left)).toEqual([2, 1, 0]);
    expect(s.w).toBeCloseTo(0.31 + 0.15, 9);
  });

  it('steering burns fuel, and an empty tank still turns the ship, slowly and free', () => {
    const s = enterSystem(empty, { ...newRun(), fuel: 1 });
    const log = play(s, { ...IDLE, steer: 1 }, 1);
    expect(only(log, 'fuelEmpty')).toHaveLength(1);
    expect(s.bearing).toBeGreaterThan(empty.entry.bearing + 0.1);
    const { bearing, clock } = s;
    play(s, { ...IDLE, steer: 1 }, 1);
    const { rate, mass, dry } = TUNING.steer;
    expect(s.bearing - bearing).toBeCloseTo((dry * rate * clock) / (1 + mass * s.w), 1);
    expect(s.res.fuel).toBe(0);
  });

  it('pickups give what the system says, up to what fits', () => {
    for (const [kind, amount, added] of [
      ['fuel', 12, 12],
      ['fuel', 60, 40],
    ] as const) {
      const system = alone(({ spec, bodies }) => {
        spec.bodies = [];
        bodies.length = 0;
        spec.pickups = [{ id: 0, kind, amount, body: -1, r: 200, angle0: -Math.PI / 2, angVel: 0 }];
      });
      const s = enterSystem({ ...system, entry: { offset: 0, bearing: 0 } }, newRun());
      expect(only(play(s, IDLE, 6), 'pickup')).toMatchObject([{ kind, added }]);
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
      expect(after).toBeLessThan(0.15);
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

  it('a casual player reaches the third system with fuel left', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let r = seed;
      const random = () => {
        r = (r * 48271) % 2147483647;
        return r / 2147483647;
      };
      let run = newRun();
      for (let i = 0; i < 2; i++) run = flySystem(slingSystem(i, seed), run, 'casual', random).run;
      expect(run.system).toBe(2);
      expect(run.fuel).toBeGreaterThan(10);
    }
  });
});

describe('orbs and green', () => {
  it('leaves a boost orb where it is while the charges are full', () => {
    const system = alone(({ spec, bodies }) => {
      spec.bodies = [];
      bodies.length = 0;
      spec.pickups = [
        { id: 0, kind: 'boost', amount: 1, body: -1, r: 200, angle0: -Math.PI / 2, angVel: 0 },
      ];
    });
    system.entry = { offset: 0, bearing: 0 };
    const full = enterSystem(system, newRun());
    expect(only(play(full, IDLE, 6), 'pickup')).toEqual([]);
    expect(full.pickupTaken[0]).toBe(0);
    const spent = enterSystem(system, newRun());
    spent.res.boost = 1;
    expect(only(play(spent, IDLE, 6), 'pickup')).toMatchObject([{ kind: 'boost', added: 1 }]);
  });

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

  it('ends the run at the last pip', () => {
    const s = enterSystem(wall(false), { ...newRun(), hull: 1 });
    expect(only(play(s, IDLE, 20), 'over')).toHaveLength(1);
    expect(s.outcome).toBe('destroyed');
    expect(leaveSystem(s)).toMatchObject({ hull: 0, system: 0, stars: [] });
  });
});

describe('the rim and the gate', () => {
  const away = (bearing: number): ProtoSystem => ({
    ...empty,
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

  it('carries a drifting ship out within 15 s of reaching the rim, at every speed and at no cost', () => {
    for (const w of [0.2, 1, 5]) {
      for (const bearing of [-1.4, 0.9, 1.5]) {
        const s = enterSystem(away(bearing), { ...newRun(), w });
        play(s, IDLE, 40, (q) => q.log.some((e) => e.type === 'rim'));
        expect(s.inRim).toBe(true);
        let farthest = 0;
        play(s, IDLE, 15, (q) => {
          farthest = Math.max(farthest, Math.hypot(q.x, q.y));
          return false;
        });
        expect(s.outcome).toBe('exited');
        expect(farthest).toBeLessThan(s.spec.radius + 3);
        expect(s.w).toBe(w);
        expect(s.res.hull).toBe(4);
      }
    }
  });

  it('lets a ship out of the current when the player steers inward', () => {
    const s = enterSystem(away(1.4), newRun());
    play(s, IDLE, 40, (q) => q.inRim);
    play(s, IDLE, 1);
    const side = Math.sign(wrapPi(Math.atan2(-s.x, -s.y) - s.bearing));
    // A little under half a turn: from along the rim to well inside it.
    play(s, { ...IDLE, steer: side }, 0.6);
    play(s, IDLE, 1);
    expect(s.inRim).toBe(false);
    expect(Math.hypot(s.x, s.y)).toBeLessThan(s.spec.radius - TUNING.rim.depth);
  });

  it('keeps a good player out of the hot zone at the speed cap', () => {
    for (const index of [2, 3]) {
      const run = { ...newRun(), w: TUNING.speed.maxW };
      expect(flySystem(slingSystem(index, 1), run, 'sharp', () => 0.5).hits).not.toContain('hot');
    }
  });

  it('gives stars for 0.25, 0.5 and 0.8', () => {
    expect([0.2, 0.25, 0.5, 0.79, 0.8].map((d) => starsFor(1, 1 + d))).toEqual([0, 1, 2, 2, 3]);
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
    const [straight, casual, sharp] = [fly('straight'), fly('casual'), fly('sharp')];
    expect(straight).toMatchObject({ slings: 0, stars: 0 });
    for (const f of [casual, sharp]) expect(f.outcome).toBe('exited');
    expect(sharp.maxSlings).toBeGreaterThan(0);
    expect(sharp.gain / sharp.slings).toBeGreaterThan(casual.gain / casual.slings);
  });
});

describe('the run', () => {
  it('counts each rung once', () => {
    const s = enterSystem(empty, { ...newRun(), w: 1.45 });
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
      const s = enterSystem(fixtureSystem(seed % 3), { ...newRun(), w: rnd() * 4.8 });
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
