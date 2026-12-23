import { describe, expect, it } from 'vitest';
import type { BodySpec, ReleasePreview, ShipStats, SlingQuality, TransitInput } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { betaOfP, slingGain, subVel } from '@/core/lorentz';
import { BODY_STRIDE, VX, VY, X, Y } from './bodies';
import { fxBlackHole, fxEmpty, fxSunlike } from './fixtures';
import { refreshRelease, release, releasePreview } from './motion';
import { clone, type SimState } from './state';
import { arena, BALANCE, BOOST, COAST, fly, HOLD, LOCKED, launch, only, place } from './test-kit';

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

  it('grades slings by the share of the body speed taken along, however the ship came in', () => {
    const grade = (share: number, bearing = Math.PI) => {
      const s = place(launch(arena(moving(0.3)), 1, LOCKED), 130, 0, bearing, 0.5);
      const seen = preview();
      fly(s, 1, HOLD);
      const log = fly(s, 900, (q) => {
        if (!releasePreview(q, seen)) return COAST;
        const taken = (seen.w - q.tWRel) / Math.atanh(0.3);
        return q.t > 0.5 && Math.abs(taken - share) < 0.02 ? COAST : HOLD;
      });
      return only(log, 'tetherRelease')[0]!.event.quality;
    };
    expect(grade(0.95)).toBe('perfect');
    expect(grade(0.7)).toBe('good');
    expect(grade(0.3)).toBe('ok');
    expect(grade(0.05)).toBe('bad');
    expect(grade(-0.3)).toBe('bad');
    // Flying along with the body there is next to nothing to gain, but a good direction still counts.
    expect(grade(0.95, 0)).toBe('perfect');
    expect(grade(0.7, 0)).toBe('good');
  });

  it('grades a free turn around a body at rest as ok, neither a feat nor bad', () => {
    for (let hold = 1; hold < 60; hold++) {
      const s = place(launch(arena(HANDLE)), 30, -10, 0.3, 0.77);
      fly(s, hold, HOLD);
      expect(only(fly(s, 1, COAST), 'tetherRelease')[0]!.event.quality).toBe('ok');
      expect(s.perfects).toBe(0);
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
  const { reelAuto, reelK, windK } = BALANCE.transit;
  const reelBy = (reel: number): TransitInput => ({ ...HOLD, reel });

  /** Rapidity a body at 0.3 c gives per unit of ln(shrink). */
  const wind = windK * Math.atanh(0.3);
  /** A ship on the line of a body that moves at 0.3 c, `radius` out, right after the grab. */
  const grab = (radius: number, stats: Partial<ShipStats> = {}, bearing = 0, w = 0.8) => {
    const s = place(
      launch(arena(moving(0.3)), 1, { ...FREE_LINE, ...stats }),
      100 + radius,
      0,
      bearing,
      w,
    );
    fly(s, 1, HOLD);
    return { s, r0: s.tRadius, w0: s.tWRel };
  };
  /** Rapidity around the body right after a release. The bodies move after it, so ask the held state. */
  const rapidityAround = (held: SimState, after: SimState) => {
    const body = { x: held._bodies[VX]!, y: held._bodies[VY]! };
    const beta = betaOfP({ x: after.px, y: after.py }, { x: 0, y: 0 });
    const rel = subVel(body, beta, { x: 0, y: 0 });
    return Math.atanh(Math.hypot(rel.x, rel.y));
  };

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

  it('winds the ship up by windK times the body rapidity times ln(r0 / r), faster and faster', () => {
    const { s, r0, w0 } = grab(48);
    const spin = () => (C_SU * Math.tanh(s.tWRel)) / s.tRadius;
    const slow = spin();
    let previous = 0;
    fly(s, 400, () => {
      expect(spin()).toBeGreaterThan(previous);
      previous = spin();
      return HOLD;
    });
    expect(s.windUp).toBeCloseTo(wind * Math.log(r0 / s.tRadius), 9);
    expect(s.windUp).toBeGreaterThan(0.15);
    expect(s.tWRel).toBeCloseTo(w0 + s.windUp, 9);
    expect(spin() / slow).toBeGreaterThan(2.5);
  });

  it('a body at rest gives no speed, but the ship still whirls faster on a shorter line', () => {
    const s = place(launch(arena(HANDLE), 1, FREE_LINE), 48, 0, 0, 0.5);
    fly(s, 400, HOLD);
    expect(s.tRadius).toBeLessThan(20);
    expect([s.windUp, s.tWRel]).toEqual([0, expect.closeTo(0.5, 12)]);
  });

  it('stops at the anchor minimum and at the ring', () => {
    const { s, r0 } = grab(30);
    fly(s, 1000, reelBy(1));
    expect(s.tRadius).toBeCloseTo(5, 12);
    expect(s.windUp).toBeCloseTo(wind * Math.log(r0 / 5), 9);
    fly(s, 3000, reelBy(-1));
    expect(s.tRadius).toBeCloseTo(50, 12);
  });

  it('letting line out never removes speed, and pulling it back in pays nothing twice', () => {
    const { s, r0, w0 } = grab(30);
    fly(s, 100, reelBy(1));
    const wound = s.tWRel;
    const least = s.visitMinR;
    expect(wound).toBeGreaterThan(w0 + 0.1);
    fly(s, 200, reelBy(-1));
    expect(s.tRadius).toBeGreaterThan(least);
    expect(s.tWRel).toBe(wound);
    while (s.tRadius > least * 1.01) {
      fly(s, 1, HOLD);
      expect(s.tWRel).toBe(wound);
    }
    fly(s, 60, HOLD);
    expect(s.tWRel - w0).toBeCloseTo(wind * Math.log(r0 / s.tRadius), 9);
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
    const kept = rapidityAround(held, after) - (held.tWRel - held.windUp);
    expect(kept).toBeCloseTo(keep * held.windUp, 9);
    expect(out.dw).toBeCloseTo(after.w - held.tWIn, 9);
    expect([held.w, held.bearing]).toEqual([out.w, out.bearing]);
  });

  it('a ship braked to less than its wind-up leaves no faster than it spins', () => {
    const { s } = grab(48, { windMul: 5 });
    const seen = preview();
    // Up to the best direction, because a perfect release keeps the most.
    fly(s, 2000, (q) => {
      releasePreview(q, seen);
      if (q.tick > 300 && Math.abs(q.bearing - seen.bearingBest) < 0.1) q.outcome = 'exited';
      return HOLD;
    });
    s.outcome = null;
    s.tWRel = s.windUp / 2;
    refreshRelease(s);
    const held = clone(s) as SimState;
    const [out] = only(fly(s, 1, COAST), 'tetherRelease');
    expect(out!.event.quality).toBe('perfect');
    expect(rapidityAround(held, s)).toBeCloseTo(held.tWRel, 9);
  });

  it('a spent body still turns the ship for free, takes losses in full and pays a boost', () => {
    const swing = (best: number, input: TransitInput, quality: SlingQuality) => {
      const { s } = grab(30, {}, Math.PI);
      s.bodyBest[0] = best;
      fly(s, 60, HOLD);
      fly(s, 1, input);
      for (let i = 0; i < 3000; i++) {
        const trial = clone(s) as SimState;
        const [out] = only(fly(trial, 1, COAST), 'tetherRelease');
        if (out!.event.quality === quality) return { out: out!.event, s: trial };
        fly(s, 1, HOLD);
      }
      throw new Error(`no ${quality} release`);
    };
    const fresh = swing(0, HOLD, 'perfect');
    const { dw } = fresh.out;
    expect(dw).toBeGreaterThan(0.3);
    expect(fresh.s.perfects).toBe(1);
    const spent = swing(9, HOLD, 'perfect');
    expect(spent.out.dw).toBeCloseTo(0, 9);
    expect(spent.out.bearing).toBeCloseTo(fresh.out.bearing, 9);
    expect(spent.s.perfects).toBe(0);
    // A better second try gets the difference.
    expect(swing(0.1, HOLD, 'perfect').out.dw).toBeCloseTo(dw - 0.1, 9);
    const boosted = swing(9, { ...HOLD, boost: true }, 'perfect');
    expect(boosted.out.dw).toBeGreaterThanOrEqual(0.12);
    const lost = grab(30, {}, 0).s;
    lost.bodyBest[0] = 9;
    fly(lost, 300, (q) => (q.w < q.tWIn - 0.1 ? COAST : HOLD));
    expect(lost.w).toBeLessThan(0.7);
  });

  it('just holding on stops short of the heat, and reeling in by hand goes deeper', () => {
    const hot = arena({ ...moving(0.3), heat: { radius: 20, rate: 0.4 } });
    const hold = (input: TransitInput) => {
      const s = place(launch(hot, 1, { ...FREE_LINE, heatMul: 0 }), 140, 0, 0, 0.8);
      fly(s, 2000, input);
      return s.tRadius;
    };
    expect(hold(HOLD)).toBeCloseTo(21, 9);
    expect(hold(reelBy(0.5))).toBeCloseTo(5, 9);
    // Grabbed inside the zone, the line pays out to the same place, and the other way by hand.
    const inside = (input: TransitInput, ticks: number) => {
      const s = place(launch(hot, 1, { ...FREE_LINE, heatMul: 0 }), 112, 0, 0, 0.8);
      fly(s, 1, HOLD);
      const before = s.tRadius;
      expect(before).toBeLessThan(13);
      fly(s, ticks, input);
      return s.tRadius / before;
    };
    expect(inside(HOLD, 120)).toBeCloseTo((1 + reelAuto * DT) ** 120, 9);
    expect(inside(reelBy(-1), 1)).toBeGreaterThanOrEqual(1 + reelAuto * DT);
    expect(inside(reelBy(0.5), 1)).toBeLessThan(1);
    const s = place(launch(hot, 1, { ...FREE_LINE, heatMul: 0 }), 112, 0, 0, 0.8);
    fly(s, 2000, HOLD);
    expect([s.tRadius, s.windUp]).toEqual([expect.closeTo(21, 9), 0]);
  });

  it('a full hold of seven half turns from the ring of a star costs no hull', () => {
    const star = arena({ ...HANDLE, heat: { radius: 25, rate: 0.41 } });
    const s = place(launch(star, 1, { maxTetherAngle: 7 * Math.PI }), 48, 0, 0, 0.5);
    const log = fly(s, 20_000, (q) => (q.cooldown > 0 ? COAST : HOLD));
    expect(only(log, 'tetherOverheat').length).toBeGreaterThan(0);
    expect([s.damageTaken, only(log, 'heatWarning').length]).toEqual([0, 0]);
    expect(s.visitMinR).toBeCloseTo(25 * 1.05, 9);
  });

  it('an overheated line keeps no wind-up', () => {
    const { s, w0 } = grab(40, { maxTetherAngle: 9 });
    let held = clone(s) as SimState;
    const log = fly(s, 3000, (q) => {
      if (q.mode !== ShipMode.Tethered) return COAST;
      held = clone(q) as SimState;
      return HOLD;
    });
    const after = clone(held) as SimState;
    fly(after, 1, HOLD);
    expect(only(log, 'tetherOverheat')).toHaveLength(1);
    expect(only(log, 'tetherRelease')[0]!.event.forced).toBe(true);
    expect(held.windUp).toBeGreaterThan(0.05);
    expect(rapidityAround(held, after)).toBeCloseTo(w0, 9);
  });

  it('every body pays its best swing once, however often it is swung around', () => {
    const one = arena(moving(0.3)).bodies[0]!;
    const other: BodySpec = { ...one, orbit: { ...one.orbit!, meanAnomaly0: Math.PI } };
    const s = launch(arena(moving(0.3), {}, [other]), 1, FREE_LINE);
    let last = 0;
    let paid = 0;
    for (let i = 0; i < 200; i++) {
      const body = i % 2;
      // 30 out from the body, on the side away from the centre, flying against its motion.
      const o = body * BODY_STRIDE;
      const [bx, by] = [s._bodies[o + X]!, s._bodies[o + Y]!];
      const along = Math.atan2(s._bodies[o + VX]!, s._bodies[o + VY]!);
      place(s, bx * 1.3, by * 1.3, along + Math.PI, 0.8);
      s.sweepBody = -1;
      s.cooldown = 0;
      fly(s, 100 + ((i * 7) % 40), HOLD);
      expect(s.tBody).toBe(body);
      const [out] = only(fly(s, 1, COAST), 'tetherRelease');
      paid += Math.max(0, out!.event.dw);
      expect(s.dwEarned).toBeGreaterThanOrEqual(last);
      // All the speed gained so far is each body's best swing, and nothing on top.
      expect(paid).toBeCloseTo(s.dwEarned, 9);
      expect(s.dwEarned).toBe(s.bodyBest[0]! + s.bodyBest[1]!);
      last = s.dwEarned;
    }
    expect(s.dwEarned).toBeGreaterThan(0.3);
  });

  it('dwEarned counts gains that the speed limit cuts off, but never losses', () => {
    // Against the body's motion, so already at the limit around it.
    const flight = (windMul: number) => {
      const { s } = grab(48, { windMul }, Math.PI, 3.55);
      expect(s.tWRel).toBe(BALANCE.run.maxW);
      const seen = preview();
      while (s.tick < 400 || Math.abs(s.bearing - seen.bearingBest) > 0.2) {
        fly(s, 1, HOLD);
        releasePreview(s, seen);
      }
      const { windUp } = s;
      const [out] = only(fly(s, 1, COAST), 'tetherRelease');
      expect(out!.event.quality).toBe('perfect');
      return { windUp, earned: s.dwEarned };
    };
    const wound = flight(1);
    expect(wound.windUp).toBeGreaterThan(0.15);
    expect(wound.earned - flight(0).earned).toBeCloseTo(wound.windUp, 9);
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
    expect(s.dwEarned).toBe(0); // no swing, no medal progress
    fly(s, 1, COAST);
    expect(fly(s, 1, BOOST)).toEqual([]);
  });

  it('pressed together with a grab, fires at once as a tethered boost', () => {
    const s = place(launch(arena(HANDLE)), 27.5, 0, 0, 0.5);
    const log = fly(s, 1, { ...HOLD, boost: true });
    expect(log.map((l) => l.event.type)).toEqual(['tetherEngage', 'boost']);
    expect(only(log, 'boost')[0]!.event.oberth).toBeCloseTo(1.5, 9);
    // A body at rest always grades ok, which keeps 30% of the kick.
    expect(s.w).toBeCloseTo(0.5 + 0.3 * 0.12 * 1.5, 9);
    const [out] = only(fly(s, 1, COAST), 'tetherRelease');
    expect(out!.event.dw).toBeCloseTo(0.3 * 0.12 * 1.5, 9);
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

  it('on a tether, also pulls the line in by a fifth at once, winding as it goes', () => {
    const s = place(launch(arena(moving(0.3)), 1, LOCKED), 140, 0, 0, 0.8);
    fly(s, 10, HOLD);
    const { tRadius, tWRel } = s;
    const [b] = only(fly(s, 1, { ...HOLD, boost: true }), 'boost');
    expect(s.tRadius).toBeCloseTo(0.8 * tRadius, 12);
    const wound = BALANCE.transit.windK * Math.atanh(0.3) * Math.log(1 / 0.8);
    expect(s.windUp).toBeCloseTo(b!.event.dw + wound, 9);
    expect(s.tWRel).toBeCloseTo(tWRel + b!.event.dw + wound, 9);
    expect(Math.hypot(s.x - s._bodies[X]!, s.y - s._bodies[Y]!)).toBeCloseTo(s.tRadius, 9);
  });

  it('the pull stops at the shortest line', () => {
    const s = place(launch(arena(HANDLE), 1, LOCKED), 5.5, 0, 0, 0.5);
    fly(s, 1, HOLD);
    fly(s, 1, { ...HOLD, boost: true });
    expect(s.tRadius).toBeCloseTo(5, 12);
  });

  it('on a tether, is wind-up: kept as well as the release is timed, lost when the line overheats', () => {
    const windKeep = { perfect: 1, good: 0.6, ok: 0.3, bad: 0 };
    for (const best of [0, 9]) {
      const s = place(
        launch(arena(moving(0.3)), 1, { reelMul: 0, heatMul: 0 }),
        140,
        0,
        Math.PI,
        0.8,
      );
      fly(s, 1, HOLD);
      fly(s, 1, { ...HOLD, boost: true });
      expect(s.res.boost).toBe(0);
      s.bodyBest[0] = best;
      const plain = clone(s) as SimState;
      plain.tWRel -= plain.windUp;
      plain.windUp = 0;
      plain._kick = 0;
      const seen = new Set<string>();
      for (let i = 0; i < 200; i++) {
        s.tAngle = plain.tAngle = (i / 200) * 2 * Math.PI;
        refreshRelease(s, true, true);
        refreshRelease(plain, true, true);
        expect(s.w).toBeCloseTo(plain.w, 9);
        release(s, false);
        const out = s.events.pop();
        s.mode = ShipMode.Tethered;
        s.bodyBest[0] = best;
        if (out?.type !== 'tetherRelease') throw new Error('no release');
        seen.add(out.quality);
        // All that a spent body has to give is the boost.
        if (best > 0) expect(out.dw).toBeLessThanOrEqual(windKeep[out.quality] * s._kick + 1e-9);
      }
      expect(seen.size).toBeGreaterThanOrEqual(3);
    }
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
    expect(at(5).w).toBeCloseTo(0.5 + 0.3 * 0.24, 9);
    expect(at(5).gained).toBeCloseTo(0.3 * 0.24, 9);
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
