import { describe, expect, it } from 'vitest';
import type { FieldSpec, ResourceKind, SystemSpec } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { makeRng } from '@/core/prng';
import { BODY_STRIDE, X, Y } from './bodies';
import {
  fxBlackHole,
  fxBusy,
  fxDock,
  fxGiant,
  fxRipples,
  fxSunlike,
  TRANSIT_FIXTURES,
} from './fixtures';
import { predict } from './predict';
import { clone, copyInto, create, hash, result, type SimState } from './state';
import { arena, BALANCE, COAST, fly, HOLD, LOCKED, launch, masher, only, place } from './test-kit';

const fixtures = Object.entries(TRANSIT_FIXTURES);
const RIGHT = { ...COAST, steer: 1 };
/** Lets a test run on for as long as it likes. */
const TOUGH = { maxHull: 1e9, maxSnacks: 1e9, maxTetherAngle: 1e9 };

describe('free flight', () => {
  it('flies straight at beta times C_SU when nothing acts', () => {
    const s = place(launch(arena()), -50, -50, 0.6, 1.2);
    fly(s, 120);
    const d = C_SU * Math.tanh(1.2);
    expect(s.x).toBeCloseTo(-50 + d * Math.sin(0.6), 9);
    expect(s.y).toBeCloseTo(-50 + d * Math.cos(0.6), 9);
  });

  it('steers clockwise for positive steer, at the rated turn and cost, without changing speed', () => {
    const s = place(launch(arena()), 0, 0, 0, 1);
    fly(s, 60, RIGHT);
    const t = BALANCE.transit;
    expect(s.bearing).toBeCloseTo((t.steerRate / (1 + t.steerMassK)) * 0.5, 9);
    expect(s.w).toBeCloseTo(1, 9);
    expect(s.res.fuel).toBeCloseTo(60 - t.steerFuelPerSecond * 0.5, 9);
  });

  it('says once that the fuel is gone, and then flies straight', () => {
    const s = place(launch(arena()), 0, 0, 0, 0.3);
    s.res.fuel = 0.55;
    const log = fly(s, 30, RIGHT);
    const perTick = BALANCE.transit.steerFuelPerSecond * DT;
    expect(only(log, 'fuelEmpty').map((l) => l.tick)).toEqual([Math.ceil(0.55 / perTick)]);
    expect(s.res.fuel).toBe(0);
    const { bearing } = s;
    fly(s, 10, RIGHT);
    expect(s.bearing).toBe(bearing);
  });

  const push = (field: FieldSpec, x: number, w = 0.5) => {
    const s = place(launch(arena({}, { fields: [field] })), x, 0, 0, w);
    fly(s, 1);
    return [s.px, s.py - Math.sinh(w)].map((dp) => dp / DT);
  };

  it('gravity, wind and gravitational waves push along the radius', () => {
    const gravity: FieldSpec = { kind: 'gravity', body: 0, mu: 400, soft: 10, maxRadius: 60 };
    expect(push(gravity, 30)[0]).toBeCloseTo(-400 / 1000, 9);
    expect(push(gravity, 61)[0]).toBeCloseTo(0, 9);
    const wind: FieldSpec = { kind: 'wind', body: 0, strength: 0.4, radius: 100 };
    expect(push(wind, 25)[0]).toBeCloseTo(0.3, 9);
    const wave: FieldSpec = {
      kind: 'gwave',
      body: 0,
      amplitude: 0.2,
      wavelength: 80,
      omega: 3,
      radius: 100,
    };
    expect(push(wave, 20)[0]).toBeCloseTo(0.2 * Math.cos(-2 * 3 * DT + Math.PI / 2), 9);
  });

  it('drag slows without turning', () => {
    const drag: FieldSpec = { kind: 'drag', body: 0, inner: 10, outer: 50, k: 0.6 };
    const [dx, dy] = push(drag, 30);
    expect(dx).toBeCloseTo(0, 12);
    expect(dy).toBeCloseTo(-0.6 * Math.sinh(0.5), 9);
    expect(push(drag, 51)[1]).toBeCloseTo(0, 9);
  });

  it('rapidity stays between the floor and the cap', () => {
    const drag: FieldSpec = { kind: 'drag', body: 0, inner: 0, outer: 300, k: 5 };
    const slow = place(launch(arena({}, { fields: [drag] })), 0, 0, 0.2, 0.5);
    fly(slow, 500);
    expect(slow.w).toBe(BALANCE.run.minW);
    expect(slow.bearing).toBeCloseTo(0.2, 9);
    const fast = place(launch(arena()), 0, 0, 0.2, 3.55);
    fly(fast, 1, { ...COAST, boost: true });
    expect(fast.w).toBe(BALANCE.run.maxW);
  });
});

describe('invariants', () => {
  it('1 and 9: speed stays below light and resources within bounds under random input', () => {
    const total = 1_000_000;
    let ticks = 0;
    let round = 0;
    let worst = 0;
    let outOfBounds = 0;
    const seen = new Set<string>();
    while (ticks < total) {
      const { spec } = fixtures[round % fixtures.length]![1];
      const w = [0.12, 0.3, 1, 2, 3.6][round % 5]!;
      const s = launch(spec, round % 3, {}, w);
      const act = masher(round);
      // Every other pass over the fixtures starts near the centre, where the horizons, heat and beams are.
      const rng = makeRng(round);
      const central = Math.floor(round / fixtures.length) % 2 === 1;
      if (central) place(s, rng.range(-90, 90), -90, rng.range(-0.8, 0.8), w);
      while (s.outcome === null && s.tick < 20000) {
        fly(s, 1, act);
        const beta = Math.hypot(s.px, s.py) / Math.sqrt(1 + s.px ** 2 + s.py ** 2);
        if (!(beta <= worst)) worst = beta; // also catches NaN
        const { fuel, snacks, boost, hull, scrap, exotic } = s.res;
        const { maxFuel, maxSnacks, maxBoost, maxHull } = s.stats;
        const low = Math.min(fuel, snacks, boost, hull, scrap, exotic);
        const ok =
          low >= 0 &&
          fuel <= maxFuel &&
          snacks <= maxSnacks &&
          boost <= maxBoost &&
          hull <= maxHull &&
          s.heat < 1;
        if (!ok) outOfBounds++;
        for (const e of s.events) seen.add(e.type);
      }
      ticks += s.tick;
      if (s.outcome !== null) seen.add(s.outcome);
      round++;
    }
    expect(worst).toBeGreaterThan(0.99);
    expect(worst).toBeLessThan(1);
    expect(outOfBounds).toBe(0);
    // The mashing really did reach every corner of the rules.
    expect([...seen].sort()).toEqual(
      [
        ...['boost', 'collision', 'damage', 'death', 'dockProgress', 'docked', 'exit', 'flareWarn'],
        ...['fuelEmpty', 'heatWarning', 'pickup', 'scoop', 'shellHit', 'stun', 'tetherEngage'],
        ...['tetherOverheat', 'tetherRelease', 'destroyed', 'exited', 'swallowed'],
      ].sort(),
    );
  }, 60_000);

  it.each(fixtures)('6: %s: coasting through the safe lanes does no damage', (_, fixture) => {
    for (const lane of fixture.safeLanes) {
      for (const w of [0.3, 0.6]) {
        const s = launch(fixture.spec, lane, {}, w);
        fly(s, 30_000);
        const ending = expect.stringMatching('exited|docked');
        expect([lane, w, s.outcome, s.damageTaken]).toEqual([lane, w, ending, 0]);
      }
    }
  });

  it('7: the same inputs give the same hash after 20,000 ticks', () => {
    const run = () => {
      // Huge rings: wherever the ship flies, there is always something to grab.
      const s = launch(fxBusy, 1, { ...TOUGH, anchorRingMul: 40 });
      s.spec = { ...fxBusy, radius: 1e6 };
      s.res.snacks = 1e6;
      const rng = makeRng(77);
      fly(s, 20_000, () => ({
        anchor: !rng.chance(0.01),
        steer: rng.range(-1, 1),
        boost: rng.chance(0.1),
      }));
      expect([s.tick, s.outcome]).toEqual([20_000, null]);
      expect(s.tethers).toBeGreaterThan(100);
      return hash(s);
    };
    const first = run();
    expect(run()).toBe(first);
    // Changing this value changes every seeded run. Only do so together with a deliberate rule change.
    expect(first).toBe(3982685388);
  });

  it('8: a clone is independent and copyInto restores exactly', () => {
    const s = launch(fxSunlike, 0);
    fly(s, 1200, masher(5));
    expect(s.outcome).toBeNull();
    const saved = clone(s);
    const before = hash(s);
    expect(saved).toEqual(s);
    fly(saved, 500, masher(6));
    expect(hash(s)).toBe(before);
    fly(s, 500, masher(9));
    const other = clone(s);
    copyInto(s, saved);
    expect(s).toEqual(saved);
    expect(hash(s)).toBe(hash(saved));
    fly(s, 100, masher(3));
    fly(saved, 100, masher(3));
    expect(hash(s)).toBe(hash(saved));
    expect(hash(other)).not.toBe(hash(s));
  });

  it('8: copyInto covers every field of the state', () => {
    const src = launch(fxBusy) as unknown as Record<string, unknown>;
    const fields = Object.keys(src);
    for (const key of fields) {
      const v = src[key];
      if (typeof v === 'number') src[key] = v + 1;
      else if (typeof v === 'boolean') src[key] = !v;
      else if (v instanceof Uint8Array || v instanceof Float64Array) v.fill(1);
    }
    src.bodyBest = fxBusy.bodies.map((_, i) => i + 1);
    src.outcome = 'docked';
    src.res = { fuel: 1, snacks: 2, scrap: 3, exotic: 4, boost: 5, hull: 6 };
    src.collected = { fuel: 7, snacks: 8, scrap: 9, exotic: 10, boost: 11, hull: 12 };
    src.events = [{ type: 'fuelEmpty' }];
    const dst = launch(fxBusy);
    copyInto(dst, src as unknown as SimState);
    expect(dst).toEqual(src);
    expect(dst.res).not.toBe(src.res);
    expect(dst.events).not.toBe(src.events);
    expect(dst.bodyBest).not.toBe(src.bodyBest);
  });

  it('9: collected matches what was added', () => {
    let gains = 0;
    for (const { id, orbit } of fxSunlike.bodies) {
      if (orbit === null || id === 6) continue;
      const s = launch(fxSunlike, 0, { maxTetherAngle: 1e9 });
      // Circle each planet where its pickups are, then where its scoop band is.
      const r = fxSunlike.pickups.find((p) => p.body === id)?.r ?? 12;
      const o = id * BODY_STRIDE;
      place(s, s._bodies[o + X]! + r, s._bodies[o + Y]!, 0, 0.5);
      const start = { ...s.res };
      const log = fly(s, 1200, HOLD);
      const { scoop, anchor } = fxSunlike.bodies[id]!;
      if (scoop !== null) s.tRadius = Math.max(anchor!.minRadius, scoop.inner) + 0.5;
      log.push(...fly(s, 700, HOLD));
      const added: Partial<Record<ResourceKind, number>> = {};
      for (const { event } of log) {
        if (event.type === 'pickup' || event.type === 'scoop') {
          added[event.kind] = (added[event.kind] ?? 0) + event.amount;
          gains++;
        }
      }
      expect(s.pickupCount).toBe(only(log, 'pickup').length);
      expect(s.res.fuel - start.fuel).toBeCloseTo(s.collected.fuel, 9);
      expect(s.res.snacks - start.snacks).toBeCloseTo(s.collected.snacks - s.rationsUsed, 9);
      expect(s.res.scrap - start.scrap).toBeCloseTo(s.collected.scrap, 9);
      // What is still in an open scoop window has been added but not announced.
      const open = s._scoopGain.reduce((a, b) => a + b, 0);
      const announced = Object.values(added).reduce((a, b) => a + b, 0);
      const total = Object.values(s.collected).reduce((a, b) => a + b, 0);
      expect(announced + open).toBeCloseTo(total, 9);
    }
    expect(gains).toBeGreaterThan(20);
  });
});

describe('collecting', () => {
  const stocked: SystemSpec = arena(
    {},
    { pickups: [{ id: 0, kind: 'fuel', amount: 50, body: -1, r: 0, angle0: 0, angVel: 0 }] },
  );
  it('takes a pickup once and only as much as fits', () => {
    const s = place(launch(stocked), 0, -10, 0, 0.5);
    const log = fly(s, 200);
    expect(log).toHaveLength(1);
    expect(log[0]!.event).toEqual({
      type: 'pickup',
      kind: 'fuel',
      amount: 40,
      id: 0,
      x: 0,
      y: 0,
      z: 0,
      combo: 1,
    });
    const speed = C_SU * Math.tanh(0.5) * DT;
    expect(log[0]!.tick).toBe(Math.ceil((10 - 4) / speed));
    expect([s.res.fuel, s.collected.fuel, s.pickupTaken[0]]).toEqual([100, 40, 1]);
  });

  it('keeps snacks above the capacity until they are eaten, and adds none meanwhile', () => {
    const snack = {
      id: 0,
      kind: 'snacks',
      amount: 1,
      body: -1,
      r: 0,
      angle0: 0,
      angVel: 0,
    } as const;
    const { ship, run } = BALANCE;
    const bag = { ...run.start, snacks: ship.maxSnacks + 2 };
    const s = create(arena({}, { pickups: [snack] }), { lane: 1, w: 0.5 }, ship, bag, BALANCE);
    expect(s.res.snacks).toBe(ship.maxSnacks + 2);
    place(s as SimState, 0, 0, 0, 0.5);
    const [taken] = only(fly(s, 1), 'pickup');
    expect(taken!.event.amount).toBe(0);
    expect(s.collected.snacks).toBe(0);
    expect(s.res.snacks).toBeCloseTo(ship.maxSnacks + 2 - s.rationsUsed, 12);
  });

  it('misses a pickup just out of reach', () => {
    expect(fly(place(launch(stocked), 4.01, -10, 0, 0.5), 200)).toEqual([]);
  });

  describe('pickup chains', () => {
    /** Scrap at the given distances along +y, passed at about 36 su per second. */
    const row = (...at: number[]): SystemSpec => {
      const make = (r: number, id: number) =>
        ({ id, kind: 'scrap', amount: 4, body: -1, r, angle0: Math.PI / 2, angVel: 0 }) as const;
      return arena({}, { pickups: at.map(make) });
    };
    const combos = (s: SimState, ticks: number) =>
      only(fly(s, ticks), 'pickup').map(({ event }) => {
        return [event.combo, event.amount];
      });

    it('each pickup within the window adds a quarter, up to three times', () => {
      const s = place(
        launch(row(...Array.from({ length: 11 }, (_, i) => 10 + 5 * i))),
        0,
        0,
        0,
        0.5,
      );
      const seen = combos(s, 400);
      expect(seen.map((c) => c[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(seen.map((c) => c[1])).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 12]);
      expect(s.res.scrap).toBe(96);
      expect(s.collected.scrap).toBe(96);
    });

    it('raises only fuel and scrap, never snacks, exotic matter or boost charges', () => {
      const kinds = ['scrap', 'fuel', 'snacks', 'exotic', 'boost', 'scrap'] as const;
      const spec = row(...kinds.map((_, i) => 10 + 5 * i));
      spec.pickups = spec.pickups.map((p, i) => ({ ...p, kind: kinds[i]!, amount: 4 }));
      const s = place(launch(spec), 0, 0, 0, 0.5);
      s.res.snacks = 2; // leaves room in the pantry
      expect(combos(s, 400).map((c) => c[1])).toEqual([4, 5, 4, 4, 2, 9]);
    });

    it('pays whole units, at least one', () => {
      const spec = row(10, 15, 20);
      const amounts = [0.3, 5, 5];
      spec.pickups = spec.pickups.map((p, i) => ({ ...p, amount: amounts[i]! }));
      expect(combos(place(launch(spec), 0, 0, 0, 0.5), 400)).toEqual([
        [1, 1],
        [2, 6],
        [3, 8],
      ]);
    });

    it('ends when the window runs out, and the longest chain is kept', () => {
      const speed = C_SU * Math.tanh(0.5);
      const near = 1.2 * speed - 1;
      const far = 1.2 * speed + 1;
      const s = place(launch(row(10, 10 + near, 10 + near + far)), 0, 0, 0, 0.5);
      expect(combos(s, 600)).toEqual([
        [1, 4],
        [2, 5],
        [1, 4],
      ]);
      fly(s, 150);
      expect([s.combo, s.comboTimer]).toEqual([0, 0]);
      fly(s, 5000);
      expect(result(s).bestCombo).toBe(2);
    });
  });

  it('scooping on a tether is faster the faster the ship spins', () => {
    const band = { inner: 5, outer: 60, resource: 'scrap', rate: 1 } as const;
    const spec = arena({ scoop: band, anchor: { ringRadius: 60, minRadius: 5 } });
    const s = place(launch(spec, 1, LOCKED), 20, 0, 0, 0.8);
    fly(s, 1);
    expect(s.res.scrap).toBeCloseTo(DT, 12);
    fly(s, 1, HOLD);
    const before = s.res.scrap;
    fly(s, 60, HOLD);
    const spin = (C_SU * Math.tanh(s.tWRel)) / s.tRadius;
    expect(spin).toBeGreaterThan(1.5);
    expect(s.res.scrap - before).toBeCloseTo(60 * DT * (1 + spin / 3), 9);
  });

  it('scoops at the stated rate and reports every quarter second and on leaving', () => {
    const spec = arena({ scoop: { inner: 20, outer: 40, resource: 'scrap', rate: 8 } });
    const s = place(launch(spec), 0, 19, 0, 0.3);
    const log = fly(s, 400);
    const amounts = only(log, 'scoop').map((l) => l.event.amount);
    expect(amounts.slice(0, -1)).toEqual(amounts.slice(0, -1).map(() => expect.closeTo(2, 9)));
    expect(amounts.at(-1)).toBeLessThan(2);
    const seconds = 20 / (C_SU * Math.tanh(0.3));
    expect(Math.abs(s.res.scrap - 8 * seconds)).toBeLessThan(8 * 2 * DT);
    expect(amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(s.res.scrap, 9);
  });
});

describe('docking', () => {
  const port = (maxRelBeta: number) =>
    arena(
      { anchor: { ringRadius: 40, minRadius: 3 } },
      { dock: { body: 0, radius: 30, maxRelBeta, holdSeconds: 1 } },
    );
  it('docks after holding for a second, with progress on the way', () => {
    const s = place(launch(port(0.4)), 0, -29, 0, 0.3);
    const log = fly(s, 500);
    expect(log.at(-1)).toEqual({ tick: 120, event: { type: 'docked', body: 0 } });
    expect(only(log, 'dockProgress')).toHaveLength(10);
    expect(only(log, 'dockProgress')[4]!.event.fraction).toBeCloseTo(0.5, 9);
    expect([s.outcome, s.mode]).toEqual(['docked', ShipMode.Docked]);
  });

  it('does not dock when too fast, also not on a tether', () => {
    const s = place(launch(port(0.4)), 0, -29, 0, 0.6);
    expect(fly(s, 2000, COAST).map((l) => l.event.type)).toEqual(['exit']);
    const held = place(launch(port(0.4)), 20, 0, 0, 0.6);
    fly(held, 200, HOLD);
    expect([held.mode, held.dockTimer]).toEqual([ShipMode.Tethered, 0]);
  });

  it('a tether to the dock counts as inside, and letting go of the limit resets the timer', () => {
    const s = place(launch(port(0.4)), 35, 0, 0, 0.3);
    fly(s, 60, HOLD);
    expect(s.dockTimer).toBeCloseTo(0.5, 9);
    s.tWRel = 0.6;
    fly(s, 1, HOLD);
    expect(s.dockTimer).toBe(0);
    s.tWRel = 0.3;
    fly(s, 200, HOLD);
    expect(s.outcome).toBe('docked');
  });

  it('the kiosk fixture can be docked with by holding one button', () => {
    const s = launch(fxDock, 1);
    fly(s, 20_000, HOLD);
    expect(s.outcome).toBe('docked');
  });
});

describe('clocks and hunger', () => {
  it('ship time runs slower by gamma', () => {
    const s = place(launch(arena()), 0, -100, 0, 2);
    fly(s, 120);
    expect(s.properSeconds).toBeCloseTo(1 / Math.cosh(2), 9);
    const perSecond = BALANCE.hunger.transitRationsPerSecond;
    expect(s.rationsUsed).toBeCloseTo(perSecond / Math.cosh(2), 12);
  });

  it('warns when snacks run low and ends the run when they are gone', () => {
    const s = place(launch(arena(), 1, { hungerMul: 5000 }), 0, 0, 0, 0.12);
    s.res.snacks = 2;
    const log = fly(s, 1000);
    expect(log.map((l) => l.event.type)).toEqual(['snacksLow', 'death']);
    expect(s.outcome).toBe('starved');
    expect(s.res.snacks).toBe(0);
    expect(s.rationsUsed).toBeCloseTo(2, 12);
  });

  const hungry = (mode: 'off' | 'hull', snacks: number): SimState => {
    const s = place(launch(arena(), 1, { hungerMul: 5000 }), 0, 0, 0, 0.12);
    s.balance = {
      ...BALANCE,
      hunger: { ...BALANCE.hunger, starveMode: mode, starveRefill: 2 } as never,
    };
    s.res.snacks = snacks;
    return s;
  };

  it("mode 'off': nobody gets hungry, even with an empty pantry", () => {
    const full = hungry('off', 2);
    const empty = hungry('off', 0);
    expect([...fly(full, 1000), ...fly(empty, 1000)]).toEqual([]);
    expect([full.res.snacks, full.rationsUsed, empty.outcome]).toEqual([2, 0, null]);
  });

  it("mode 'hull': an empty pantry costs a hull pip and refills, until the last pip", () => {
    const s = hungry('hull', 0.5);
    s.res.hull = 2;
    const log = fly(s, 20);
    expect(only(log, 'damage').map((l) => l.event.hull)).toEqual([1]);
    expect([s.res.hull, s.outcome]).toEqual([1, null]);
    expect(s.res.snacks).toBeGreaterThan(0.5);
    const rest = fly(s, 1000);
    expect(only(rest, 'damage')).toHaveLength(1);
    expect(only(rest, 'death').map((l) => l.event.cause)).toEqual(['hull']);
    expect(s.outcome).toBe('destroyed');
  });
});

describe('leaving', () => {
  it('exits at the rim with the direction of travel', () => {
    const s = place(launch(arena()), 200, 0, 0.9, 1);
    const log = fly(s, 1000);
    expect(log.map((l) => l.event)).toEqual([
      { type: 'exit', bearing: expect.closeTo(0.9, 9), w: expect.closeTo(1, 9) },
    ]);
    expect(Math.hypot(s.x, s.y)).toBeGreaterThanOrEqual(300);
    expect(result(s)).toMatchObject({ outcome: 'exited', exitBearing: s.bearing, w: s.w });
  });

  it('a tethered ship may swing past the rim', () => {
    const edge = arena({
      anchor: { ringRadius: 40, minRadius: 3 },
      orbit: { a: 290, e: 0, argPeri: 0, meanAnomaly0: 0, period: 1e9, dir: 1 },
    });
    const s = place(launch(edge, 1, LOCKED), 270, 0, 0, 0.5);
    let farthest = 0;
    fly(s, 400, (q) => {
      farthest = Math.max(farthest, Math.hypot(q.x, q.y));
      return HOLD;
    });
    expect(farthest).toBeGreaterThan(305);
    expect(s.outcome).toBeNull();
  });

  it('losing the last hull pip wins over leaving, docking and collecting on the same tick', () => {
    // The ship starts one tick from overheating, on its last pip.
    const oven = { heat: { radius: 295, rate: 1 } };
    const doomed = (rest: Partial<SystemSpec>, x: number) => {
      const s = place(launch(arena(oven, rest)), x, 0, Math.PI / 2, 1);
      s.res.hull = 1;
      s.heat = 1 - 1e-6;
      return s;
    };
    const leaving = doomed({ radius: 200 }, 199.9);
    const docking = doomed({ dock: { body: 0, radius: 50, maxRelBeta: 1, holdSeconds: DT } }, 10);
    const pickup = {
      id: 0,
      kind: 'hull',
      amount: 1,
      body: -1,
      r: 10,
      angle0: 0,
      angVel: 0,
    } as const;
    const collecting = doomed({ pickups: [pickup] }, 10);
    for (const s of [leaving, docking, collecting]) {
      expect(fly(s, 1).map((l) => l.event.type)).toEqual(['damage', 'death']);
      expect([s.outcome, s.mode, s.res.hull]).toEqual(['destroyed', ShipMode.Dead, 0]);
    }
  });

  it('has no result before the stage ends', () => {
    expect(() => result(launch(arena()))).toThrow('before the stage ended');
  });
});

describe('prediction', () => {
  it.each([
    ['fxSunlike', fxSunlike],
    ['fxBlackHole', fxBlackHole],
    ['fxGiant', fxGiant],
    ['fxRipples', fxRipples],
  ] as const)('%s: is exactly the path the ship then flies', (_, spec) => {
    const s = launch(spec, 1);
    fly(s, 900);
    const out = new Float32Array(400);
    const points = predict(s, 3, 6, out);
    expect(points).toBe(60);
    for (let i = 0; i < points; i++) {
      fly(s, 6);
      expect([Math.fround(s.x), Math.fround(s.y)]).toEqual([out[i * 2], out[i * 2 + 1]]);
    }
  });

  it('predicts the path after letting go now when tethered', () => {
    const spec = arena({ anchor: { ringRadius: 50, minRadius: 5 } });
    const s = place(launch(spec), 30, 0, 0, 0.5);
    fly(s, 50, HOLD);
    const before = hash(s);
    const out = new Float32Array(64);
    expect(predict(s, 1, 10, out)).toBe(12);
    expect(hash(s)).toBe(before);
    fly(s, 120, COAST);
    expect([out[22], out[23]]).toEqual([Math.fround(s.x), Math.fround(s.y)]);
  });

  it('stops at a body, at the rim and at the end of the buffer', () => {
    const wall = arena({ kind: 'planet', radius: 10, collide: 'bounce' });
    const out = new Float32Array(40);
    const speed = C_SU * Math.tanh(0.5) * DT;
    const toWall = predict(place(launch(wall), 0, -30, 0, 0.5), 5, 10, out);
    expect(toWall).toBe(Math.floor((30 - 11) / speed / 10));
    expect(predict(place(launch(arena()), 0, 290, 0, 0.5), 5, 10, out)).toBe(
      Math.floor(10 / speed / 10),
    );
    expect(predict(place(launch(arena()), 0, 0, 0, 0.5), 5, 1, out)).toBe(20);
  });
});
