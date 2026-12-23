import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import type { TransitState } from '@/contracts';
import { transit } from '@/sim';
import { lerpAngle, shipPosition } from './interpolate';
import { formatGain, lineColor } from './marks';
import { COAST, HOLD, launch, near, previewOf, transitSim } from './shots/flights';
import { StageFrame, steerFrom } from './stage';
import { releaseGrade, swingWindow } from './swing';

const { fxSunlike: spec } = transit;
const at = (id: number, t: number) =>
  transitSim.bodyState(spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const swingAround = (id: number, distance: number, bearing: number): TransitState => {
  const s = launch(spec, near(spec, id, distance, -1.2, 0.7, bearing));
  while (s.tSweep <= 0.3) transitSim.step(s, HOLD);
  return s;
};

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
      expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeCloseTo(
        prev.tRadius + (curr.tRadius - prev.tRadius) * alpha,
        9,
      );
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

describe('releaseGrade', () => {
  it('counts lost speed as good when braking for a dock', () => {
    const p = { w: 0.5, dw: -0.1, bearing: 0, wBest: 0.8, bearingBest: 0 };
    expect(releaseGrade(p, 0.6)).toBeLessThan(0);
    expect(releaseGrade(p, 0.6, true)).toBeGreaterThan(0.5);
  });
});

describe('lineColor', () => {
  it('runs from cyan through white to red', () => {
    const at = (heat: number) => lineColor(heat, new Color());
    expect(at(0).b).toBeGreaterThan(at(0).r);
    expect(at(0.5).r).toBeCloseTo(at(0.5).b, 9);
    expect(at(1).r).toBeGreaterThan(2 * at(1).b);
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
      expect(w.half).toBeGreaterThan(0.1);
      // Let the sim itself grade a release just inside and just outside the window.
      const gradeAt = (angle: number) => {
        const turned = transitSim.clone(s);
        turned.tAngle = angle;
        transitSim.step(turned, HOLD);
        transitSim.step(turned, COAST);
        const e = turned.events.find((event) => event.type === 'tetherRelease');
        return e?.type === 'tetherRelease' ? e.quality : null;
      };
      expect(gradeAt(w.best)).toBe('perfect');
      for (const side of [-1, 1]) {
        expect(gradeAt(w.best + side * 0.85 * w.half)).toBe('perfect');
        expect(gradeAt(w.best + side * 1.2 * w.half)).toBe('good');
      }
    },
  );

  it('agrees with the sim at the speed limit, where part of the wind-up is cut off', () => {
    const s = launch(spec, near(spec, 3, 30, -1.9, 1.4, 1.2));
    s.balance = { ...s.balance, run: { ...s.balance.run, maxW: 1.4 } };
    let perfect = 0;
    let wrong = 0;
    for (let i = 0; i < 240; i++) {
      transitSim.step(s, HOLD);
      const p = previewOf(s);
      if (!p) break;
      const w = swingWindow(s, at(3, s.t), p, 0.9, { best: 0, half: 0 });
      const off = Math.abs(lerpAngle(w.best, s.tAngle, 1) - w.best);
      const free = transitSim.clone(s);
      transitSim.step(free, COAST);
      const e = free.events.find((event) => event.type === 'tetherRelease');
      const graded = e?.type === 'tetherRelease' && e.quality === 'perfect';
      if (graded) perfect++;
      if (graded !== off < w.half) wrong++;
    }
    expect(perfect).toBeGreaterThan(10);
    // Only where the ship crosses an edge of the window.
    expect(wrong).toBeLessThan(12);
  });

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
