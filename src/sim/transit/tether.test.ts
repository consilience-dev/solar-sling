import { describe, expect, it } from 'vitest';
import type { BodySpec, ReleasePreview, SlingQuality } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { betaOfP, slingGain, subVel } from '@/core/lorentz';
import { BODY_STRIDE, VX, VY, X, Y } from './bodies';
import { fxBlackHole, fxEmpty, fxSunlike } from './fixtures';
import { refreshRelease, releasePreview } from './motion';
import { clone, type SimState } from './state';
import { arena, BALANCE, BOOST, COAST, fly, HOLD, LOCKED, launch, only, place } from './test-kit';
import { type ReelInput, reelTuning } from './v7';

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
  it('invariant 2: at a fixed radius, a body at rest leaves the rapidity unchanged', () => {
    for (const w of [0.12, 0.3, 1, 3.6]) {
      const s = place(
        launch(arena(HANDLE), 1, { ...LOCKED, maxTetherAngle: 1e9 }),
        30,
        -10,
        0.3,
        w,
      );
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
    const s = place(launch(arena(HANDLE), 1, LOCKED), 30, 0, 0, 0.5);
    const log = fly(s, 2000, HOLD);
    const [hot] = only(log, 'tetherOverheat');
    const [free] = only(log, 'tetherRelease');
    expect(free!.tick).toBe(hot!.tick);
    expect(free!.event.forced).toBe(true);
    expect(only(log, 'stun').map((l) => l.event.seconds)).toEqual([0.3]);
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
      const s = place(launch(arena(spinning), 1, LOCKED), x, 0, 0, 0.6);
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
    const s = place(launch(fxBlackHole, 1, { ...LOCKED, maxTetherAngle: 1e9 }), 60, 0, 0, 0.9);
    fly(s, 1000, HOLD);
    expect(s.tRadius).toBeCloseTo(60, 9);
  });
});

describe('releasing', () => {
  it('invariant 3: the gain is slingGain for the angles actually flown', () => {
    for (const beta of [0.1, 0.35, 0.55]) {
      for (const w of [0.2, 0.8, 2.5]) {
        for (const hold of [2, 40, 97, 160]) {
          const s = place(launch(arena(moving(beta)), 1, LOCKED), 130, -8, -0.4, w);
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
    const s = place(launch(arena(moving(0.3)), 1, LOCKED), 130, 0, Math.PI, 0.5);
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
    const s = place(launch(arena(HANDLE), 1, LOCKED), 10, 0, 0, 0.3);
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

  it('a used-up body does not block the grab of the next one in range', () => {
    const other: BodySpec = {
      ...arena(HANDLE).bodies[0]!,
      orbit: { a: 60, e: 0, argPeri: 0, meanAnomaly0: 0, period: 1e9, dir: 1 },
    };
    const s = place(launch(arena(HANDLE, {}, [other])), 25, 0, 0, 0.3);
    fly(s, 1, HOLD);
    expect(s.tBody).toBe(0);
    s.tSweep = s.stats.maxTetherAngle;
    fly(s, 1, COAST);
    fly(s, 12, HOLD);
    // Still deeper in the first ring than in the second.
    expect([s.mode, s.tBody]).toEqual([ShipMode.Tethered, 1]);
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

describe('reeling in', () => {
  const FREE_LINE = { maxTetherAngle: 1e9 };
  const { reelAuto, reelK, windK } = reelTuning(BALANCE);
  const reelBy = (reel: number): ReelInput => ({ ...HOLD, reel });

  it('a held line shortens by itself, faster or slower with the reel input', () => {
    const after = (reel: number) => {
      const s = place(launch(arena(HANDLE), 1, FREE_LINE), 30, 0, 0, 0.5);
      fly(s, 1, HOLD);
      fly(s, 60, reelBy(reel));
      return s.tRadius;
    };
    for (const reel of [0, 1, 0.5, -1]) {
      const perTick = 1 - (reelAuto + reelK * reel) * DT;
      expect(after(reel)).toBeCloseTo(30 * perTick ** 60, 9);
    }
    expect(after(-1)).toBeGreaterThan(30);
  });

  it('winds the ship up by windK times ln(r0 / r), and spins it faster and faster', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 48, 0, 0, 0.5);
    const spin = () => (C_SU * Math.tanh(s.tWRel)) / s.tRadius;
    fly(s, 1, HOLD);
    const slow = spin();
    let previous = 0;
    fly(s, 400, () => {
      expect(spin()).toBeGreaterThan(previous);
      previous = spin();
      return HOLD;
    });
    expect(s.windUp).toBeCloseTo(windK * Math.log(48 / s.tRadius), 9);
    expect(s.tWRel).toBeCloseTo(0.5 + s.windUp, 9);
    expect(spin() / slow).toBeGreaterThan(2.5);
    const [out] = only(fly(s, 1, COAST), 'tetherRelease');
    expect(out!.event.dw).toBeCloseTo(s.windUp, 9);
  });

  it('stops at the anchor minimum and at the ring', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 30, 0, 0, 0.5);
    fly(s, 1000, reelBy(1));
    expect(s.tRadius).toBeCloseTo(5, 12);
    expect(s.windUp).toBeCloseTo(windK * Math.log(30 / 5), 9);
    fly(s, 3000, reelBy(-1));
    expect(s.tRadius).toBeCloseTo(50, 12);
  });

  it('letting line out never removes speed, and pulling it back in pays nothing twice', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 30, 0, 0, 0.5);
    fly(s, 100, reelBy(1));
    const wound = s.tWRel;
    const least = s.visitMinR;
    fly(s, 200, reelBy(-1));
    expect(s.tRadius).toBeGreaterThan(least);
    expect(s.tWRel).toBe(wound);
    while (s.tRadius > least * 1.01) {
      fly(s, 1, HOLD);
      expect(s.tWRel).toBe(wound);
    }
    fly(s, 60, HOLD);
    expect(s.tWRel - 0.5).toBeCloseTo(windK * Math.log(30 / s.tRadius), 9);
  });

  it('grabbing the same body again cannot wind up the same line twice', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 20, 0, 0, 0.3);
    fly(s, 200, HOLD);
    const least = s.visitMinR;
    fly(s, 1, COAST);
    fly(s, 60, COAST); // drifts outward, inside the ring
    fly(s, 1, HOLD);
    expect(s.mode).toBe(ShipMode.Tethered);
    expect(s.tRadius).toBeGreaterThan(least * 1.2);
    expect([s.visitMinR, s.windUp]).toEqual([least, 0]);
    const w = s.tWRel;
    fly(s, 30, HOLD);
    expect(s.tRadius).toBeGreaterThan(least);
    expect(s.tWRel).toBe(w);
  });

  it('a new visit starts a new record', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 20, 0, 0, 0.3);
    fly(s, 200, HOLD);
    fly(s, 1000, (q) => (Math.hypot(q.x, q.y) < 60 ? COAST : HOLD));
    place(s, 40, 0, 0, 0.3);
    fly(s, 1, COAST);
    fly(s, 1, HOLD);
    expect(s.visitMinR).toBeCloseTo(s.tRadius, 12);
    expect(s.visitMinR).toBeGreaterThan(39);
  });

  it('the line to a dock keeps its length and winds nothing up', () => {
    const dock = { body: 0, radius: 10, holdSeconds: 100, maxRelBeta: 0.2 };
    const s = place(launch(arena(HANDLE, { dock }), 1, FREE_LINE), 30, 0, 0, 0.15);
    fly(s, 300, reelBy(1));
    expect(s.mode).toBe(ShipMode.Tethered);
    expect(s.tRadius).toBeCloseTo(30, 1);
    expect(s.tRadius).toBe(s.visitMinR);
    expect(s.windUp).toBe(0);
  });

  it('does not lift a ship out of the pull of a black hole', () => {
    const s = place(launch(fxBlackHole, 1, { ...FREE_LINE, heatMul: 0 }), 40, 0, 0, 0.9);
    fly(s, 5000, reelBy(1));
    expect(s.outcome).toBe('swallowed');
  });

  /** Swings around a moving body until the release would have the wanted quality, then lets go. */
  const releaseAt = (quality: SlingQuality) => {
    const s = place(launch(arena(moving(0.3)), 1, FREE_LINE), 130, 0, Math.PI, 0.8);
    fly(s, 60, HOLD);
    for (let i = 0; i < 3000; i++) {
      const trial = clone(s) as SimState;
      const [out] = only(fly(trial, 1, COAST), 'tetherRelease');
      if (out!.event.quality === quality) return { held: s, out: out!.event, after: trial };
      fly(s, 1, HOLD);
    }
    throw new Error(`no ${quality} release`);
  };

  it.each([
    ['perfect', 1],
    ['good', 0.6],
    ['ok', 0.3],
    ['bad', 0],
  ] as const)('a %s release keeps %f of the wind-up', (quality, keep) => {
    const { held, out, after } = releaseAt(quality);
    expect(held.windUp).toBeGreaterThan(0.01);
    const beta = betaOfP({ x: after.px, y: after.py }, { x: 0, y: 0 });
    // The release happens before the bodies move, so take their velocity from the held state.
    const body = { x: held._bodies[VX]!, y: held._bodies[VY]! };
    const rel = subVel(body, beta, { x: 0, y: 0 });
    const kept = Math.atanh(Math.hypot(rel.x, rel.y)) - (held.tWRel - held.windUp);
    expect(kept).toBeCloseTo(keep * held.windUp, 9);
    expect(out.dw).toBeCloseTo(after.w - held.tWIn, 9);
    expect([held.w, held.bearing]).toEqual([out.w, out.bearing]);
  });

  it('a ship braked to less than its wind-up leaves no faster than it spins', () => {
    const s = place(launch(arena(HANDLE), 1, { ...FREE_LINE, windMul: 5 }), 48, 0, 0, 0.12);
    fly(s, 300, HOLD);
    s.tWRel = s.windUp / 2;
    s.tWIn = 0;
    refreshRelease(s);
    fly(s, 1, COAST);
    expect(Math.hypot(s.px, s.py)).toBeLessThanOrEqual(Math.sinh(s.tWRel) + 1e-12);
  });

  it('an overheated line keeps no wind-up', () => {
    const s = place(launch(arena(HANDLE)), 40, 0, 0, 0.5);
    const log = fly(s, 3000, (q) => (q.cooldown > 0 ? COAST : HOLD));
    const [out] = only(log, 'tetherRelease');
    expect(only(log, 'tetherOverheat')).toHaveLength(1);
    expect(out!.event.forced).toBe(true);
    expect(s.visitMinR).toBeLessThan(35);
    expect(out!.event.w).toBeCloseTo(0.5, 9);
    expect(s.dwEarned).toBeLessThan(1e-9);
  });

  it('dwEarned is the best swing of each body, however often they are swung around', () => {
    const other: BodySpec = {
      ...arena(HANDLE).bodies[0]!,
      orbit: { a: 60, e: 0, argPeri: 0, meanAnomaly0: 0, period: 1e9, dir: 1 },
    };
    const s = place(launch(arena(HANDLE, {}, [other]), 1, FREE_LINE), 0, 0, 0, 0.5);
    const best = [0, 0];
    let last = 0;
    for (let i = 0; i < 200; i++) {
      const body = i % 2;
      place(s, body === 0 ? -30 : 90, 0, 0, 0.5);
      s.sweepBody = -1;
      s.cooldown = 0;
      fly(s, 100 + ((i * 7) % 40), HOLD);
      expect(s.tBody).toBe(body);
      const [out] = only(fly(s, 1, COAST), 'tetherRelease');
      best[body] = Math.max(best[body]!, out!.event.dw);
      expect(s.dwEarned).toBeGreaterThanOrEqual(last);
      expect(s.dwEarned).toBeCloseTo(best[0]! + best[1]!, 12);
      expect(s.dwEarned).toBe(s.bodyBest[0]! + s.bodyBest[1]!);
      last = s.dwEarned;
    }
    expect(s.dwGained).toBeGreaterThan(50 * s.dwEarned);
  });

  it('dwEarned counts gains that the speed limit cuts off, but never losses', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 48, 0, 0, 3.55);
    fly(s, 400, HOLD);
    fly(s, 1, COAST);
    expect(s.w).toBeCloseTo(BALANCE.run.maxW, 9);
    expect(s.windUp).toBeCloseTo(windK * Math.log(48 / s.visitMinR), 9);
    expect(s.windUp).toBeGreaterThan(0.09);
    expect(s.dwEarned).toBeCloseTo(s.windUp, 6);
    const fast = place(launch(arena(moving(0.3)), 1, LOCKED), 130, 0, Math.PI, 3.4);
    const seen = preview();
    fly(fast, 1, HOLD);
    fly(fast, 2000, (q) => {
      releasePreview(q, seen);
      return Math.abs(q.bearing - seen.bearingBest) < 0.05 ? COAST : HOLD;
    });
    expect(fast.w).toBeLessThanOrEqual(BALANCE.run.maxW);
    expect(fast.dwEarned).toBeGreaterThan(0.3);
    expect(fast.dwEarned).toBeGreaterThan(fast.dwGained);
    const losing = place(launch(arena(moving(0.3)), 1, LOCKED), 130, 0, 0, 0.8);
    fly(losing, 200, (q) => (q.w < q.tWIn - 0.1 && q.tick > 1 ? COAST : HOLD));
    expect(losing.dwEarned).toBe(0);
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
      const s = place(launch(arena(HANDLE), 1, LOCKED), x, 0, 0, 0.5);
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
  expect(s.w).toBeCloseTo(BALANCE.run.startW, 12);
  expect(s.bearing).toBe(0);
  expect(() => launch(fxEmpty, 3)).toThrow('no entry lane 3');
  expect(s._bodies).toHaveLength(fxSunlike.bodies.length * BODY_STRIDE);
});
