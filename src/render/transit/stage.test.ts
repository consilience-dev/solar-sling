import { describe, expect, it } from 'vitest';
import type { TransitState } from '@/contracts';
import { transit } from '@/sim';
import { lerpAngle, shipPosition } from './interpolate';
import { formatGain } from './marks';
import { COAST, flyUntil, HOLD, launch, near, previewOf, transitSim } from './shots/flights';
import { StageFrame, steerFrom } from './stage';
import { releaseGrade, swingWindow } from './swing';

const { fxSunlike: spec } = transit;
const at = (id: number, t: number) =>
  transitSim.bodyState(spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const swingAround = (id: number, distance: number, bearing: number): TransitState =>
  flyUntil(launch(spec, near(spec, id, distance, -1.2, 0.7, bearing)), HOLD, (s) => s.tSweep > 0.3)
    .curr;

describe('lerpAngle', () => {
  it('takes the short way across the wrap', () => {
    expect(lerpAngle(3.1, -3.1, 0.5)).toBeCloseTo(Math.PI, 9);
    expect(lerpAngle(-3.1, 3.1, 0.5)).toBeCloseTo(-Math.PI, 9);
    expect(lerpAngle(1, 2, 0.25)).toBeCloseTo(1.25, 12);
  });
});

describe('shipPosition', () => {
  it('stays on the circle around a moving body between two states', () => {
    const curr = swingAround(2, 24, 1.2);
    const prev = transitSim.clone(curr);
    for (let i = 0; i < 40; i++) transitSim.step(curr, HOLD);
    prev.tAngle += 2 * Math.PI; // a full turn apart is the same place
    const bodyAt = (id: number, t: number, out: { x: number; y: number }) =>
      Object.assign(out, at(id, t));
    for (const alpha of [0, 0.3, 0.5, 1]) {
      const p = shipPosition(prev, curr, alpha, bodyAt, { x: 0, y: 0 });
      const b = at(2, prev.t + (curr.t - prev.t) * alpha);
      expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeCloseTo(curr.tRadius, 9);
    }
    const end = shipPosition(prev, curr, 1, bodyAt, { x: 0, y: 0 });
    expect(end.x).toBeCloseTo(curr.x, 9);
    expect(end.y).toBeCloseTo(curr.y, 9);
  });
});

describe('StageFrame', () => {
  it('marks exactly the body the sim would grab', () => {
    const f = new StageFrame(spec);
    let grabbed = 0;
    for (let i = 0; i < 300; i++) {
      const a = i * 2.4;
      const s = launch(spec, { x: i * Math.cos(a), y: i * Math.sin(a), w: 0.5, bearing: 1 });
      // Let the sim refresh its body cache, then compare the marks with what a press does.
      transitSim.step(s, COAST);
      if (s.mode !== 0 || s.outcome || s.invuln > 0) continue;
      f.update(s, s, 1);
      const target = f.eligible;
      transitSim.step(s, HOLD);
      const got = s.tethers > 0 ? s.tBody : -1;
      // One tick of motion may cross a ring edge, so only compare clear cases.
      const clear = spec.bodies.every((b) => {
        const ring = b.anchor;
        const d = f.distanceTo(b.id);
        return !ring || (Math.abs(d - ring.ringRadius) > 1.5 && Math.abs(d - ring.minRadius) > 1.5);
      });
      if (!clear) continue;
      expect(target).toBe(got);
      if (got >= 0) grabbed++;
    }
    expect(grabbed).toBeGreaterThan(20);
  });

  it('reads steering back from the sim', () => {
    for (const steer of [1, -0.5, 0]) {
      const curr = launch(spec, { x: 60, y: -300, w: 0.6, bearing: 0 });
      const prev = transitSim.clone(curr);
      transitSim.step(curr, { anchor: false, steer, boost: false });
      expect(steerFrom(prev, curr)).toBeCloseTo(steer, 6);
      curr.res.fuel = prev.res.fuel + 1; // scooping while steering
      expect(steerFrom(prev, curr)).toBeCloseTo(steer, 6);
    }
  });
});

describe('formatGain', () => {
  it('never shows a signed zero', () => {
    expect([0.004, -0.004, 0.17, -0.12].map(formatGain)).toEqual([
      '0.00',
      '0.00',
      '+0.17',
      '-0.12',
    ]);
  });
});

describe('swingWindow', () => {
  it.each([1.2, -2.4])(
    'finds the best release and the edges of its window, bearing %d',
    (bearing) => {
      const s = swingAround(2, 24, bearing);
      const p = previewOf(s)!;
      const w = swingWindow(s, at(2, s.t), p, 0.9, { best: 0, half: 0 });
      const gainAt = (angle: number) => {
        const turned = transitSim.clone(s);
        turned.tAngle = angle;
        // Holding for one tick refreshes the preview at the new angle.
        transitSim.step(turned, HOLD);
        const q = previewOf(turned)!;
        return { f: q.dw / (q.wBest - s.tWIn), moved: turned.tAngle - angle };
      };
      expect(w.half).toBeGreaterThan(0.1);
      expect(gainAt(w.best).f).toBeCloseTo(1, 2);
      for (const side of [-1, 1]) expect(gainAt(w.best + side * w.half).f).toBeCloseTo(0.9, 1);
      expect(gainAt(w.best + 1.6 * w.half).f).toBeLessThan(0.8);
    },
  );

  it('is empty around a star at rest', () => {
    const s = swingAround(0, 40, 1.2);
    const p = previewOf(s)!;
    expect(swingWindow(s, at(0, s.t), p, 0.9, { best: 0, half: 0 }).half).toBe(0);
    // No direction is better than another here. All there is to win is what reeling in wound up.
    expect(p.dw).toBeCloseTo(p.wBest - s.tWIn, 3);
    expect(releaseGrade({ ...p, dw: 0, wBest: s.tWIn }, s.tWIn)).toBe(0);
    expect(releaseGrade(p, s.tWIn)).toBeGreaterThanOrEqual(0);
  });
});
