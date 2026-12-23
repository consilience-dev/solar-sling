import { describe, expect, it } from 'vitest';
import type { BodySpec, ReleasePreview } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { slingGain } from '@/core/lorentz';
import { BODY_STRIDE, VX, VY, X, Y } from './bodies';
import { fxBlackHole, fxEmpty, fxSunlike } from './fixtures';
import { releasePreview } from './motion';
import { arena, BALANCE, BOOST, COAST, fly, HOLD, launch, only, place } from './test-kit';

const HANDLE = { anchor: { ringRadius: 50, minRadius: 5 } };
/** A handle that moves at `beta` in the +y direction at t = 0. */
const moving = (beta: number): Partial<BodySpec> => ({
  ...HANDLE,
  orbit: {
    a: 100,
    e: 0,
    argPeri: 0,
    meanAnomaly0: 0,
    period: (2 * Math.PI * 100) / (beta * C_SU),
    dir: 1,
  },
});
const angleBetween = (ax: number, ay: number, bx: number, by: number) =>
  Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
const preview = (): ReleasePreview => ({ w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 });

describe('engaging', () => {
  it('tap-in engages at once, at the current distance', () => {
    const s = place(launch(arena(HANDLE)), 30, -10, 0, 0.5);
    const d = Math.hypot(30, 10);
    const [first] = fly(s, 1, HOLD);
    expect(first?.event).toMatchObject({ type: 'tetherEngage', body: 0 });
    expect(s.mode).toBe(ShipMode.Tethered);
    expect(s.tRadius).toBeCloseTo(d, 12);
    expect(s.tWRel).toBeCloseTo(0.5, 12);
    expect(s.tDir).toBe(1);
  });

  it('pre-hold engages within one tick’s travel of the ring edge', () => {
    for (const w of [0.12, 0.5, 2, 3.6]) {
      const s = place(launch(arena(HANDLE)), 20, -120, 0, w);
      const log = fly(s, 2000, (q) => (q.mode === ShipMode.Tethered ? COAST : HOLD));
      const [engaged] = only(log, 'tetherEngage');
      const travel = C_SU * Math.tanh(w) * DT;
      expect(engaged!.event.radius).toBeLessThanOrEqual(50);
      expect(engaged!.event.radius).toBeGreaterThan(50 - travel);
    }
  });

  it('works neither inside minRadius nor outside the ring', () => {
    for (const x of [4.9, 50.1]) {
      const s = place(launch(arena(HANDLE)), x, 0, 0, 0.12);
      fly(s, 1, HOLD);
      expect(s.mode).toBe(ShipMode.Free);
      expect(s.anchorArmed).toBe(true);
    }
  });

  it('takes the body whose ring it is deepest in, and the lower id on a tie', () => {
    const near = (x: number, ringRadius: number): BodySpec => ({
      ...arena({ anchor: { ringRadius, minRadius: 2 } }).bodies[0]!,
      orbit: { a: x, e: 0, argPeri: 0, meanAnomaly0: 0, period: 1e9, dir: 1 },
    });
    // 40 of 50 = 0.8 against 40 of 45 = 0.89, then a tie.
    const pick = (a: BodySpec, b: BodySpec) => {
      const s = place(launch(arena({}, {}, [a, b])), 60, 0, 0, 0.3);
      s.y -= 1e-9;
      fly(s, 1, HOLD);
      return s.tBody;
    };
    expect(pick(near(100, 45), near(20, 50))).toBe(2);
    expect(pick(near(20, 50), near(20, 50))).toBe(1);
  });

  it('remembers a press made during the cooldown', () => {
    const s = place(launch(arena(HANDLE)), 30, 0, 0, 0.12);
    fly(s, 5, HOLD);
    fly(s, 1, COAST);
    expect(s.mode).toBe(ShipMode.Free);
    const log = fly(s, 12, HOLD);
    const cooldownTicks = Math.round(BALANCE.transit.tetherCooldown / DT);
    expect(only(log, 'tetherEngage').map((l) => l.tick)).toEqual([6 + cooldownTicks]);
  });

  it('turns all relative speed into swing, even on a radial approach', () => {
    const s = place(launch(arena(HANDLE)), 0, -30, 0, 0.7);
    fly(s, 1, HOLD);
    expect(s.tWRel).toBeCloseTo(0.7, 12);
    expect(s.tDir).toBe(1);
  });
});

describe('holding', () => {
  it('invariant 2: a body at rest leaves the rapidity unchanged', () => {
    for (const w of [0.12, 0.3, 1, 3.6]) {
      const s = place(launch(arena(HANDLE), 1, { maxTetherAngle: 1e9 }), 30, -10, 0.3, w);
      fly(s, 5000, HOLD);
      expect(s.w).toBeCloseTo(w, 9);
      fly(s, 1, COAST);
      expect(s.w).toBeCloseTo(w, 9);
    }
  });

  it('invariant 4: the distance to the body is tRadius on every tick', () => {
    const s = place(launch(arena(moving(0.3)), 1, { maxTetherAngle: 1e9 }), 70, 5, 0.2, 0.6);
    fly(s, 3000, (q) => {
      if (q.mode === ShipMode.Tethered) {
        const d = Math.hypot(q.x - s._bodies[X]!, q.y - s._bodies[Y]!);
        expect(Math.abs(d - q.tRadius)).toBeLessThan(1e-9);
      }
      return HOLD;
    });
    expect(s.mode).toBe(ShipMode.Tethered);
  });

  it('overheats at maxTetherAngle and does not grab again until the button is pressed anew', () => {
    const s = place(launch(arena(HANDLE)), 30, 0, 0, 0.5);
    const log = fly(s, 2000, HOLD);
    const [hot] = only(log, 'tetherOverheat');
    const [free] = only(log, 'tetherRelease');
    expect(free!.tick).toBe(hot!.tick);
    expect(free!.event.forced).toBe(true);
    const sweepPerTick = ((C_SU * Math.tanh(0.5)) / 30) * DT;
    const ticksToHeat = Math.ceil(BALANCE.ship.maxTetherAngle / sweepPerTick);
    // One tick to engage, then the sweep, then the release.
    expect(Math.abs(hot!.tick - (ticksToHeat + 2))).toBeLessThanOrEqual(1);
    expect(only(log, 'tetherEngage')).toHaveLength(1);
  });

  it('spin adds speed one way round and takes it the other', () => {
    const spinning = {
      ...HANDLE,
      spin: { zoneRadius: 45, rate: 0.4, sense: 1 as const },
    };
    const after = (x: number) => {
      const s = place(launch(arena(spinning)), x, 0, 0, 0.6);
      fly(s, 61, HOLD);
      return s.tWRel;
    };
    const expected = 0.4 * ((45 - 25) / (45 - 5)) * 60 * DT;
    expect(after(25)).toBeCloseTo(0.6 + expected, 9); // +x side moving +y: counter-clockwise
    expect(after(-25)).toBeCloseTo(0.6 - expected, 9);
  });

  it('invariant 11: decay inside the ISCO ends at the horizon', () => {
    const s = place(launch(fxBlackHole, 1, { maxTetherAngle: 1e9, heatMul: 0 }), 22, 0, 0, 0.9);
    const log = fly(s, 5000, HOLD);
    expect(s.outcome).toBe('swallowed');
    expect(s.mode).toBe(ShipMode.Dead);
    expect(log.at(-1)!.event).toEqual({ type: 'death', cause: 'horizon' });
    expect(s.tRadius).toBeLessThanOrEqual(fxBlackHole.bodies[0]!.radius + 1);
  });

  it('outside the ISCO the circle holds', () => {
    const s = place(launch(fxBlackHole, 1, { maxTetherAngle: 1e9 }), 60, 0, 0, 0.9);
    fly(s, 1000, HOLD);
    expect(s.tRadius).toBeCloseTo(60, 9);
  });
});

describe('releasing', () => {
  it('invariant 3: the gain is slingGain for the angles actually flown', () => {
    for (const beta of [0.1, 0.35, 0.55]) {
      for (const w of [0.2, 0.8, 2.5]) {
        for (const hold of [2, 40, 97, 160]) {
          const s = place(launch(arena(moving(beta))), 130, -8, -0.4, w);
          const [vx, vy] = [Math.sin(-0.4), Math.cos(-0.4)];
          fly(s, 1, HOLD);
          const phi = Math.atanh(beta);
          const alphaIn = angleBetween(s._bodies[VX]!, s._bodies[VY]!, vx, vy);
          fly(s, hold, HOLD);
          const tx = -s.tDir * Math.sin(s.tAngle);
          const ty = s.tDir * Math.cos(s.tAngle);
          const alphaOut = angleBetween(s._bodies[VX]!, s._bodies[VY]!, tx, ty);
          const log = fly(s, 1, COAST);
          const [out] = only(log, 'tetherRelease');
          const expected = slingGain(w, phi, alphaIn, alphaOut);
          if (w + expected < BALANCE.run.minW) continue; // held up by the rapidity floor
          expect(out!.event.dw).toBeCloseTo(expected, 9);
          expect(out!.event.forced).toBe(false);
        }
      }
    }
  });

  it('gives what releasePreview promised, and stays put for that tick', () => {
    const s = place(launch(arena(moving(0.3))), 130, 0, Math.PI, 0.5);
    fly(s, 90, HOLD);
    const seen = preview();
    expect(releasePreview(s, seen)).toBe(true);
    const at = [s.x, s.y];
    const [out] = only(fly(s, 1, COAST), 'tetherRelease');
    expect(out!.event).toMatchObject({ w: seen.w, dw: seen.dw, bearing: seen.bearing });
    expect([s.x, s.y]).toEqual(at);
    expect(releasePreview(s, seen)).toBe(false);
  });

  it('head-on in and along out gains twice the body’s rapidity', () => {
    // On the outside of the orbit, flying -y against a body that moves +y.
    const s = place(launch(arena(moving(0.3))), 130, 0, Math.PI, 0.5);
    let best = 0;
    const seen = preview();
    fly(s, 1, HOLD);
    expect(s.tDir).toBe(-1);
    fly(s, 700, (q) => {
      releasePreview(q, seen);
      best = Math.max(best, seen.dw);
      return HOLD;
    });
    expect(best).toBeCloseTo(2 * Math.atanh(0.3), 3);
    expect(seen.wBest).toBeCloseTo(0.5 + 2 * Math.atanh(0.3), 3);
  });

  it('grades slings by the share of the possible gain', () => {
    const grade = (share: number) => {
      const s = place(launch(arena(moving(0.3))), 130, 0, Math.PI, 0.5);
      const seen = preview();
      fly(s, 1, HOLD);
      const log = fly(s, 900, (q) => {
        if (!releasePreview(q, seen)) return COAST;
        return seen.dw / (seen.wBest - q.tWIn) >= share ? COAST : HOLD;
      });
      return only(log, 'tetherRelease')[0]!.event.quality;
    };
    expect(grade(0.95)).toBe('perfect');
    expect(grade(0.7)).toBe('good');
    expect(grade(0.3)).toBe('ok');
    expect(grade(0.05)).toBe('bad');
  });

  it('grades a free turn around a body at rest as perfect, never bad', () => {
    for (let hold = 1; hold < 60; hold++) {
      const s = place(launch(arena(HANDLE)), 30, -10, 0.3, 0.77);
      fly(s, hold, HOLD);
      expect(only(fly(s, 1, COAST), 'tetherRelease')[0]!.event.quality).toBe('perfect');
      expect(s.perfects).toBe(1);
    }
  });

  it('counts gains but not losses', () => {
    const s = place(launch(arena(moving(0.3))), 130, 0, 0, 0.8);
    fly(s, 1, HOLD);
    fly(s, 200, (q) => (q.w < q.tWIn - 0.1 ? COAST : HOLD));
    fly(s, 1, COAST);
    expect(s.w).toBeLessThan(0.8);
    expect([s.dwGained, s.bestSling]).toEqual([0, 0]);
  });
});

describe('the sweep limit counts per visit to a body', () => {
  it('grabbing the same body again continues the count', () => {
    const s = place(launch(arena(HANDLE)), 30, 0, 0, 0.12);
    fly(s, 100, HOLD);
    fly(s, 1, COAST);
    const swept = s.tSweep;
    expect(swept).toBeGreaterThan(0.1);
    expect(s.sweepBody).toBe(0);
    fly(s, 12, HOLD);
    expect(s.mode).toBe(ShipMode.Tethered);
    expect([s.tSweep, s.sweepBody]).toEqual([swept, -1]);
  });

  it('letting go and grabbing again cannot extend a swing', () => {
    const s = place(launch(arena(HANDLE)), 10, 0, 0, 0.3);
    let held = 0;
    let previous = 0;
    fly(s, 3000, (q) => {
      if (q.mode === ShipMode.Tethered) held += Math.max(0, q.tSweep - previous);
      previous = q.tSweep;
      // Let go every 60 ticks. The ship drifts out, but stays inside the ring for many grabs.
      return q.tick % 60 === 59 ? COAST : HOLD;
    });
    const step = ((C_SU * Math.tanh(0.3)) / 10) * DT;
    expect(held).toBeLessThanOrEqual(BALANCE.ship.maxTetherAngle + step);
  });

  it('a used-up body refuses the grab until the ship has left its ring', () => {
    const s = place(launch(arena(HANDLE)), 30, 0, 0, 0.3);
    fly(s, 1, HOLD);
    s.tSweep = s.stats.maxTetherAngle - 0.04;
    fly(s, 1, COAST);
    const log = fly(s, 100, HOLD);
    expect(only(log, 'tetherEngage')).toEqual([]);
    expect([s.sweepBody, s.anchorArmed]).toEqual([0, true]);
    // Out of the ring and back in: a new visit.
    fly(s, 200, COAST);
    expect(s.sweepBody).toBe(-1);
    place(s, 30, 0, 0, 0.3);
    fly(s, 1, HOLD);
    expect([s.mode, s.tSweep]).toEqual([ShipMode.Tethered, 0]);
  });

  it('a body with a little more sweep left can still be grabbed', () => {
    const s = place(launch(arena(HANDLE)), 30, 0, 0, 0.3);
    fly(s, 1, HOLD);
    s.tSweep = s.stats.maxTetherAngle - 0.06;
    fly(s, 1, COAST);
    expect(only(fly(s, 12, HOLD), 'tetherEngage')).toHaveLength(1);
  });

  it('a different body starts from zero', () => {
    const other: BodySpec = {
      ...arena(HANDLE).bodies[0]!,
      orbit: { a: 60, e: 0, argPeri: 0, meanAnomaly0: 0, period: 1e9, dir: 1 },
    };
    const s = place(launch(arena(HANDLE, {}, [other])), 28, 0, 0, 0.5);
    fly(s, 20, HOLD);
    fly(s, 1, COAST);
    expect([s.tBody, s.sweepBody]).toEqual([0, 0]);
    s.x = 40; // still inside both rings, now closer to the other body
    fly(s, 12, HOLD);
    expect([s.tBody, s.tSweep, s.sweepBody]).toEqual([1, 0, -1]);
  });
});

describe('boost', () => {
  it('adds boostDw in free flight and keeps the direction', () => {
    const s = place(launch(arena()), 0, 0, 0.4, 0.5);
    const log = fly(s, 3, BOOST); // held down: one charge only
    expect(only(log, 'boost').map((l) => l.event)).toEqual([
      { type: 'boost', dw: expect.closeTo(0.12, 9), oberth: 1 },
    ]);
    expect(s.w).toBeCloseTo(0.62, 9);
    expect(s.bearing).toBeCloseTo(0.4, 9);
    expect(s.res.boost).toBe(0);
    expect(s.dwGained).toBeCloseTo(0.12, 9);
    fly(s, 1, COAST);
    expect(fly(s, 1, BOOST)).toEqual([]);
  });

  it('pressed together with a grab, fires at once as a tethered boost', () => {
    const s = place(launch(arena(HANDLE)), 27.5, 0, 0, 0.5);
    const log = fly(s, 1, { ...HOLD, boost: true });
    expect(log.map((l) => l.event.type)).toEqual(['tetherEngage', 'boost']);
    expect(only(log, 'boost')[0]!.event.oberth).toBeCloseTo(1.5, 9);
    expect(s.w).toBeCloseTo(0.5 + 0.12 * 1.5, 9);
    const [out] = only(fly(s, 1, COAST), 'tetherRelease');
    expect(out!.event.dw).toBeCloseTo(0.12 * 1.5, 9);
  });

  it('pressed together with a release, fires at once as a free boost', () => {
    const s = place(launch(arena(HANDLE)), 5, 0, 0, 0.5);
    fly(s, 10, HOLD);
    const log = fly(s, 1, BOOST);
    expect(log.map((l) => l.event.type)).toEqual(['tetherRelease', 'boost']);
    expect(only(log, 'tetherRelease')[0]!.event.dw).toBeCloseTo(0, 9);
    expect(only(log, 'boost')[0]!.event).toMatchObject({ oberth: 1, dw: expect.closeTo(0.12, 9) });
    expect(s.w).toBeCloseTo(0.62, 9);
    expect(s.res.boost).toBe(0);
  });

  it('is worth up to double deep in the well', () => {
    const at = (x: number) => {
      const s = place(launch(arena(HANDLE)), x, 0, 0, 0.5);
      fly(s, 1, HOLD);
      const [b] = only(fly(s, 1, { ...HOLD, boost: true }), 'boost');
      fly(s, 1, COAST);
      return { oberth: b!.event.oberth, w: s.w, gained: s.dwGained };
    };
    expect(at(5).oberth).toBeCloseTo(2, 9);
    expect(at(5).w).toBeCloseTo(0.74, 9);
    expect(at(5).gained).toBeCloseTo(0.24, 9);
    expect(at(27.5).oberth).toBeCloseTo(1.5, 9);
    expect(at(50).oberth).toBeCloseTo(1, 9);
  });
});

it('the start conditions follow the lane', () => {
  const s = launch(fxSunlike, 0);
  const x = fxSunlike.entryLanes[0]!.offset;
  expect(s.x).toBe(x);
  expect(s.y).toBeCloseTo(-Math.sqrt(520 ** 2 - x * x) + 2, 12);
  expect(s.w).toBeCloseTo(0.3, 12);
  expect(s.bearing).toBe(0);
  expect(() => launch(fxEmpty, 3)).toThrow('no entry lane 3');
  expect(s._bodies).toHaveLength(fxSunlike.bodies.length * BODY_STRIDE);
});
