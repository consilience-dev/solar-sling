import { describe, expect, it } from 'vitest';
import type { BodyState } from '@/contracts';
import { C_SU } from '@/contracts';
import { lerpAngle, shipPosition } from './interpolate';
import { bodyState } from './kepler';
import { binaryStage, freeState, sunlikeStage, swingState } from './shots/fixtures';
import { StageFrame, steerFrom } from './stage';
import { releaseGrade, swingWindow } from './swing';

const blank = (): BodyState => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const swing = { body: 2, radius: 18, angle: 0.4, dir: 1, wRel: 0.7, wIn: 0.6, sweep: 1 } as const;

describe('lerpAngle', () => {
  it('takes the short way across the wrap', () => {
    expect(lerpAngle(3.1, -3.1, 0.5)).toBeCloseTo(Math.PI, 9);
    expect(lerpAngle(-3.1, 3.1, 0.5)).toBeCloseTo(-Math.PI, 9);
    expect(lerpAngle(1, 2, 0.25)).toBeCloseTo(1.25, 12);
  });
});

describe('bodyState', () => {
  it('has the velocity its motion shows, on eccentric and nested orbits', () => {
    const h = 1e-4;
    for (const [spec, id] of [
      [binaryStage(), 1],
      [sunlikeStage(), 5],
    ] as const) {
      const at = bodyState(spec, id, 7, blank());
      const a = bodyState(spec, id, 7 - h, blank());
      const b = bodyState(spec, id, 7 + h, blank());
      expect((b.x - a.x) / (2 * h) / C_SU).toBeCloseTo(at.vx, 6);
      expect((b.y - a.y) / (2 * h) / C_SU).toBeCloseTo(at.vy, 6);
    }
  });
});

describe('shipPosition', () => {
  it('stays on the circle around a moving body between two states', () => {
    const spec = sunlikeStage();
    const prev = swingState(spec, { ...swing, angle: 3.0, t: 4 }).state;
    const curr = swingState(spec, { ...swing, angle: -3.0, t: 4.1 }).state;
    const at = blank();
    const bodyAt = (id: number, t: number, out: { x: number; y: number }) =>
      Object.assign(out, bodyState(spec, id, t, at));
    for (const alpha of [0, 0.3, 0.5, 1]) {
      const p = shipPosition(prev, curr, alpha, bodyAt, { x: 0, y: 0 });
      const b = bodyState(spec, 2, 4 + 0.1 * alpha, blank());
      expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeCloseTo(18, 9);
      expect(p.x).toBeLessThan(b.x);
    }
  });
});

describe('StageFrame', () => {
  it('marks the body the button would grab, by distance relative to ring size', () => {
    const spec = sunlikeStage();
    const planet = bodyState(spec, 2, 4, blank());
    const ring = spec.bodies[2]!.anchor!.ringRadius;
    const f = new StageFrame(spec);
    const at = (d: number) => {
      const s = freeState(spec, { x: planet.x + d, y: planet.y, w: 0.5, bearing: 0 });
      f.update(s, s, 1);
      return f.eligible;
    };
    expect(at(ring * 0.9)).toBe(2);
    expect(at(ring * 1.1)).toBe(-1);
    expect(at(spec.bodies[2]!.radius)).toBe(-1);
  });
  it('reads steering from a turn that burned fuel', () => {
    const spec = sunlikeStage();
    const a = freeState(spec, { x: 0, y: -100, w: 0, bearing: 0 });
    const b = freeState(spec, { x: 0, y: -100, w: 0, bearing: 1.6 / 120 });
    expect(steerFrom(a, b)).toBe(0);
    b.res.fuel -= 0.1;
    expect(steerFrom(a, b)).toBeCloseTo(1, 9);
  });
});

describe('swingWindow', () => {
  const spec = sunlikeStage();
  const body = bodyState(spec, 2, 4, blank());
  it.each([1, -1] as const)(
    'finds where a release is best and how wide it stays good, dir %i',
    (dir) => {
      const { state, preview } = swingState(spec, { ...swing, dir });
      const w = swingWindow(state, body, preview, 0.9, { best: 0, half: 0 });
      const gainAt = (angle: number) => {
        const p = swingState(spec, { ...swing, dir, angle }).preview;
        return p.dw / (p.wBest - swing.wIn);
      };
      expect(gainAt(w.best)).toBeCloseTo(1, 6);
      expect(gainAt(w.best + w.half)).toBeCloseTo(0.9, 6);
      expect(gainAt(w.best - w.half)).toBeCloseTo(0.9, 6);
    },
  );
  it('is empty around a body at rest', () => {
    const { state, preview } = swingState(spec, { ...swing, body: 0, radius: 30, wIn: 0.7 });
    const rest = bodyState(spec, 0, 4, blank());
    expect(swingWindow(state, rest, preview, 0.9, { best: 0, half: 0 }).half).toBe(0);
    expect(releaseGrade(preview, 0.7)).toBe(0);
  });
});
