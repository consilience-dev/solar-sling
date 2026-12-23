import { describe, expect, it } from 'vitest';
import type { BodySpec, HazardSpec } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { fxGiant } from './fixtures';
import { arena, BALANCE, COAST, fly, HOLD, LOCKED, launch, only, place } from './test-kit';

const LOSS = BALANCE.transit.crashWLoss;
const BALL: Partial<BodySpec> = { kind: 'planet', radius: 10, collide: 'bounce', damage: 1 };
const W = 0.5;
/** Distance flown per tick at rapidity W. */
const STEP = C_SU * Math.tanh(W) * DT;
const withHazard = (h: HazardSpec) => arena({}, { hazards: [h] });
/** First tick k >= 1 for which the condition holds. */
const firstTick = (when: (k: number) => boolean): number => {
  for (let k = 1; k < 5000; k++) if (when(k)) return k;
  return -1;
};

describe('collisions', () => {
  it('bounces off a planet, loses speed and one hull pip', () => {
    const s = place(launch(arena(BALL)), 0, -30, 0, W);
    const log = fly(s, 100);
    const hit = firstTick((k) => 30 - k * STEP <= 11);
    expect(only(log, 'collision')).toEqual([
      { tick: hit, event: { type: 'collision', body: 0, x: expect.closeTo(0), y: -10 } },
    ]);
    expect(only(log, 'damage').map((l) => l.event)).toEqual([
      { type: 'damage', amount: 1, cause: 'planet', hull: 3 },
    ]);
    expect(s.w).toBeCloseTo(W * (1 - LOSS), 9);
    expect(Math.abs(s.bearing)).toBeCloseTo(Math.PI, 9);
  });

  it('a glancing hit reflects about the surface normal', () => {
    // Contact at 45 degrees turns +y into +x. The ship never touches down exactly, hence the tolerance.
    const s = place(launch(arena(BALL)), 11 * Math.SQRT1_2, -30, 0, W);
    fly(s, 100);
    expect(Math.abs(s.bearing - Math.PI / 2)).toBeLessThan(0.05);
  });

  it('passes a planet by a hair without touching it', () => {
    const s = place(launch(arena(BALL)), 11.001, -30, 0, W);
    expect(fly(s, 200)).toEqual([]);
  });

  it('a star burns: more hull and nearly full heat', () => {
    const s = place(
      launch(arena({ ...BALL, kind: 'star', collide: 'burn', damage: 2 })),
      0,
      -12,
      0,
      W,
    );
    const log = fly(s, 10);
    expect(only(log, 'damage')[0]!.event).toMatchObject({ amount: 2, cause: 'star', hull: 2 });
    expect(only(log, 'heatWarning').map((l) => l.event.level)).toEqual([0.5]);
    expect(s.heat).toBeGreaterThan(0.75);
  });

  it('grace after a hit prevents a second pip, and bumpers go first', () => {
    const s = place(launch(arena(BALL), 1, { bumpers: 1 }), 0, -12, 0, W);
    const log = fly(s, 10);
    expect(only(log, 'bumper')).toHaveLength(1);
    expect(s.res.hull).toBe(4);
    place(s, 0, -12, 0, W);
    expect(only(fly(s, 10), 'collision')).toHaveLength(1);
    expect(s.damageTaken).toBe(0);
    fly(s, Math.ceil(BALANCE.transit.invulnSeconds / DT));
    place(s, 0, -12, 0, W);
    fly(s, 10);
    expect(s.damageTaken).toBe(1);
  });

  it('a planet that rams a slow ship hits it once and throws it clear', () => {
    const period = (2 * Math.PI * 100) / (0.35 * C_SU);
    const ram = arena({
      ...BALL,
      orbit: { a: 100, e: 0, argPeri: 0, meanAnomaly0: 0, period, dir: 1 },
    });
    // Just ahead of the planet and slower than it.
    const s = place(launch(ram), 100, 12, 0, 0.12);
    const log = fly(s, 400);
    expect(only(log, 'collision')).toHaveLength(1);
    expect(s.damageTaken).toBe(1);
    expect(s.w).toBeGreaterThan(Math.atanh(0.35));
  });

  it('a swelling star hits a grazing ship once', () => {
    // The surface of fxGiant moves outward faster than these ships move away from it.
    const s = place(launch(fxGiant), 0, 200, 0, W);
    s.t = 5.75;
    place(s, 27, -41.9, 0, 0.2);
    expect(only(fly(s, 480), 'collision')).toHaveLength(1);
  });

  it('a shrinking star hits a slow ship once', () => {
    // The surface of fxGiant draws back faster than this ship flies in.
    const s = place(launch(fxGiant), 0, 200, 0, W);
    s.t = 3;
    place(s, 0, -50.2, 0, 0.12);
    expect(only(fly(s, 480), 'collision')).toHaveLength(1);
  });

  it('hitting something while tethered forces a release first', () => {
    const spec = arena({ anchor: { ringRadius: 60, minRadius: 5 } }, {}, [
      {
        ...arena(BALL).bodies[0]!,
        orbit: { a: 40, e: 0, argPeri: Math.PI / 2, meanAnomaly0: 0, period: 1e9, dir: 1 },
      },
    ]);
    const s = place(launch(spec, 1, LOCKED), 40, 0, 0, W);
    const log = fly(s, 400, HOLD);
    const kinds = log.map((l) => l.event.type);
    expect(kinds.slice(0, 4)).toEqual(['tetherEngage', 'tetherRelease', 'collision', 'damage']);
    expect(only(log, 'tetherRelease')[0]!.event.forced).toBe(true);
  });

  it('a horizon ends the run even with grace left', () => {
    const s = place(launch(arena({ ...BALL, collide: 'horizon' })), 0, -12, 0, W);
    s.invuln = 1;
    expect(fly(s, 50).map((l) => l.event)).toEqual([{ type: 'death', cause: 'horizon' }]);
    expect(s.outcome).toBe('swallowed');
    const frozen = { tick: s.tick, x: s.x };
    fly(s, 1);
    expect({ tick: s.tick, x: s.x }).toEqual(frozen);
  });

  it('the last hull pip ends the run', () => {
    const s = place(launch(arena({ ...BALL, damage: 9 })), 0, -12, 0, W);
    const log = fly(s, 50);
    expect(log.at(-1)!.event).toEqual({ type: 'death', cause: 'hull' });
    expect([s.outcome, s.res.hull]).toEqual(['destroyed', 0]);
  });
});

describe('heat', () => {
  const oven = arena({ heat: { radius: 41, rate: 0.6 } });
  it('rises with depth, warns twice, then costs a pip and halves', () => {
    const s = place(launch(oven), 0, 0, 0, 0.12);
    const log = fly(s, 402, (q) => {
      place(s, 21, 0, 0, 0.12); // half way in: half the rate
      expect(q.heat).toBeLessThan(1);
      return COAST;
    });
    const perTick = 0.3 * DT;
    const [half, high] = only(log, 'heatWarning');
    expect(half!.event.level).toBe(0.5);
    expect(Math.abs(half!.tick - 0.5 / perTick)).toBeLessThan(2);
    expect(high!.event.level).toBe(0.8);
    const [burnt] = only(log, 'damage');
    expect(burnt!.event).toMatchObject({ cause: 'heat', amount: 1 });
    expect(Math.abs(burnt!.tick - 1 / perTick)).toBeLessThan(2);
    expect(Math.abs(s.heat - 0.5)).toBeLessThan(3 * perTick);
  });

  it('cools outside and never below zero', () => {
    const s = place(launch(oven), 0, 100, 0, 0.12);
    s.heat = 0.1;
    fly(s, 24);
    expect(s.heat).toBeCloseTo(0.05, 9);
    fly(s, 48);
    expect(s.heat).toBe(0);
  });
});

describe('invariant 10: each hazard hits once at a known tick, and misses by one ship radius', () => {
  // The ship flies along +x at height y above the hazard's body, starting at x = -20.
  const cross = (h: HazardSpec, y: number) => {
    const s = place(launch(withHazard(h)), -20, y, Math.PI / 2, W);
    return { s, log: fly(s, 200) };
  };
  const xAt = (k: number) => -20 + k * STEP;

  it('beam', () => {
    const beam = (length: number): HazardSpec => ({
      kind: 'beam',
      body: 0,
      count: 2,
      halfWidth: 0.05,
      innerRadius: 10,
      length,
      angVel: 0,
      phase0: Math.PI / 2,
      damage: 1,
      stunSeconds: 0.5,
    });
    const { s, log } = cross(beam(101), 100);
    const hit = firstTick((k) => {
      const d = Math.hypot(xAt(k), 100);
      return Math.atan2(-xAt(k), 100) <= 0.05 + 1 / d;
    });
    expect(only(log, 'damage')).toEqual([
      { tick: hit, event: { type: 'damage', amount: 1, cause: 'beam', hull: 3 } },
    ]);
    expect(only(log, 'stun')[0]!.tick).toBe(hit);
    expect(s.res.hull).toBe(3);
    expect(cross(beam(99), 100).log).toEqual([]);
  });

  it('a turning beam comes round on schedule', () => {
    const spec = withHazard({
      kind: 'beam',
      body: 0,
      count: 1,
      halfWidth: 0.05,
      innerRadius: 10,
      length: 200,
      angVel: 1,
      phase0: 0,
      damage: 1,
      stunSeconds: 0.5,
    });
    const s = place(launch(spec), 0, 100, 0, 0.12);
    const v = C_SU * Math.tanh(0.12) * DT;
    const hit = firstTick((k) => Math.PI / 2 - k * DT <= 0.05 + 1 / (100 + k * v));
    expect(only(fly(s, 300), 'damage').map((l) => l.tick)).toEqual([hit]);
  });

  it('a stun lets go of the tether and blocks anchor and steering', () => {
    const spec = arena(
      { anchor: { ringRadius: 60, minRadius: 5 } },
      {
        hazards: [
          {
            kind: 'beam',
            body: 0,
            count: 1,
            halfWidth: 0.05,
            innerRadius: 5,
            length: 60,
            angVel: 0,
            phase0: 0.4,
            damage: 1,
            stunSeconds: 0.5,
          },
        ],
      },
    );
    const s = place(launch(spec), 40, 0, 0, W);
    const log = fly(s, 80, { anchor: true, steer: 1, boost: false });
    const [stun] = only(log, 'stun');
    const [free] = only(log, 'tetherRelease');
    expect(free!.tick).toBe(stun!.tick + 1);
    expect(free!.event.forced).toBe(true);
    expect(s.res.fuel).toBe(BALANCE.run.start.fuel);
    expect(s.mode).toBe(ShipMode.Free);
  });

  it('flare', () => {
    const flare = (range: number): HazardSpec => ({
      kind: 'flare',
      body: 0,
      damage: 1,
      events: [
        {
          t0: 0.5,
          warn: 0.25,
          angle: Math.PI / 2,
          halfWidth: 0.5,
          speed: 200,
          range,
          thickness: 6,
        },
      ],
    });
    const { s, log } = cross(flare(120), 100);
    // The front starts at the body's surface, radius 1, at t0.
    const front = (k: number) => 1 + 200 * (k * DT - 0.5);
    const hit = firstTick(
      (k) => k * DT >= 0.5 && Math.abs(Math.hypot(xAt(k), 100) - front(k)) <= 4,
    );
    // t is a running sum, so the warning may round into the next tick.
    expect([[30], [31]]).toContainEqual(only(log, 'flareWarn').map((l) => l.tick));
    expect(only(log, 'damage').map((l) => [l.tick, l.event.cause])).toEqual([[hit, 'flare']]);
    expect(s.stun).toBe(0);
    // It dies out one ship radius short: half its thickness, the ship and 1 su of clearance.
    expect(only(cross(flare(100 - 3 - 1 - 1), 100).log, 'damage')).toEqual([]);
  });

  it('belt', () => {
    const belt = (r: number): HazardSpec => ({
      kind: 'belt',
      body: 0,
      rRef: 100,
      angVelRef: 0,
      dir: 1,
      damage: 1,
      rocks: [
        { r: 50, angle0: 0, radius: 2 },
        { r, angle0: Math.PI / 2, radius: 2 },
      ],
    });
    const { s, log } = cross(belt(101), 100);
    const hit = firstTick((k) => Math.hypot(xAt(k), 1) <= 3);
    expect(only(log, 'damage').map((l) => [l.tick, l.event.cause])).toEqual([[hit, 'asteroid']]);
    expect([...s.rockGone]).toEqual([0, 1]);
    expect(s.w).toBeCloseTo(W * (1 - LOSS / 2), 9);
    expect(s.bearing).toBeCloseTo(Math.PI / 2, 9);
    expect(cross(belt(104), 100).log).toEqual([]);
  });

  it('belt rocks orbit at Kepler speed', () => {
    const spec = withHazard({
      kind: 'belt',
      body: 0,
      rRef: 200,
      angVelRef: 0.25,
      dir: -1,
      damage: 1,
      // At a quarter of rRef the angular speed is 8 times higher: 2 rad/s.
      rocks: [{ r: 50, angle0: Math.PI / 2 + 0.6, radius: 2 }],
    });
    const s = place(launch(spec), 0, 50, 0, 0.12);
    const v = C_SU * Math.tanh(0.12) * DT;
    const hit = firstTick((k) => {
      const a = Math.PI / 2 + 0.6 - 2 * k * DT;
      return Math.hypot(50 * Math.cos(a), 50 + k * v - 50 * Math.sin(a)) <= 3;
    });
    expect(hit).toBeGreaterThan(0);
    expect(only(fly(s, 300), 'damage')[0]?.tick).toBe(hit);
  });

  it('shell', () => {
    const shell = (maxRadius: number): HazardSpec => ({
      kind: 'shell',
      body: 0,
      t0: 0,
      speed: 200,
      thickness: 6,
      maxRadius,
      heat: 0.6,
      kick: 0.2,
    });
    const { s, log } = cross(shell(200), 100);
    const gap = (k: number) => Math.abs(Math.hypot(xAt(k), 100) - 200 * k * DT);
    const hit = firstTick((k) => gap(k) <= 3);
    expect(only(log, 'shellHit')).toEqual([
      { tick: hit, event: { type: 'shellHit', hazard: 0, kick: 0.2 } },
    ]);
    expect(s.hazardFlag[0]).toBe(1);
    expect(s.py).toBeGreaterThan(0.18);
    expect(s.damageTaken).toBe(0);
    const miss = cross(shell(100 - 3 - 1), 100);
    expect(miss.log).toEqual([]);
    expect(miss.s.heat).toBe(0);
  });

  it('riding a shell outward is a boost, meeting it is a brake', () => {
    const spec = withHazard({
      kind: 'shell',
      body: 0,
      t0: 0,
      speed: 58,
      thickness: 6,
      maxRadius: 290,
      heat: 0,
      kick: 0.2,
    });
    const outward = place(launch(spec), 0, 20, 0, W);
    fly(outward, 200);
    expect(outward.w).toBeGreaterThan(W);
    const inward = place(launch(spec), 0, 150, Math.PI, W);
    fly(inward, 260);
    expect(inward.w).toBeLessThan(W);
  });

  it('jet', () => {
    const jet = (length: number): HazardSpec => ({
      kind: 'jet',
      body: 0,
      angle: Math.PI / 2,
      halfWidth: 0.05,
      innerRadius: 10,
      length,
      dwPerSecond: 0.5,
      heatRate: 0.3,
    });
    const s = place(launch(withHazard(jet(101))), -20, 100, Math.PI / 2, W);
    const enter = firstTick((k) => Math.atan2(-xAt(k), 100) <= 0.05);
    fly(s, enter - 1);
    expect([s.py, s.heat]).toEqual([expect.closeTo(0, 12), 0]);
    fly(s, 1);
    expect(s.py).toBeCloseTo(0.5 * Math.cosh(W) * DT, 9);
    expect(s.heat).toBeCloseTo(0.3 * DT, 9);
    const miss = cross(jet(99), 100).s;
    expect([miss.w, miss.heat]).toEqual([expect.closeTo(W, 12), 0]);
  });

  it('flying along a jet gains rapidity at the stated rate', () => {
    const spec = withHazard({
      kind: 'jet',
      body: 0,
      angle: Math.PI / 2,
      halfWidth: 0.1,
      innerRadius: 10,
      length: 290,
      dwPerSecond: 0.5,
      heatRate: 0,
    });
    const s = place(launch(spec), 0, 20, 0, W);
    fly(s, 120);
    expect(s.w).toBeCloseTo(W + 0.5, 2);
  });
});
