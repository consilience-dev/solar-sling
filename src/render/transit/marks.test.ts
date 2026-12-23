import { describe, expect, it, vi } from 'vitest';
import type { TransitState } from '@/contracts';
import { transit } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { TransitMarks } from './marks';
import { SpinPower } from './power';
import { flyUntil, HOLD, launch, near, previewOf, transitSim } from './shots/flights';
import { StageFrame } from './stage';

const { fxDock, fxSunlike } = transit;
const FRAME = 1 / 60;

describe('TransitMarks', () => {
  it('keeps the release numbers off the saucer through a whole swing, moving aside at most once', () => {
    for (const body of [0, 3]) {
      const f = new StageFrame(fxSunlike);
      Object.assign(f.view, { x: 0, y: 0, halfWidth: 400, halfHeight: 225 });
      f.suPerPx = 450 / 1080;
      const marks = new TransitMarks({ value: 0 });
      const text = vi.spyOn(marks.glyphs, 'text');
      const power = new SpinPower();
      let last: TransitState | null = null;
      let moves = 0;
      let moving = false;
      let ticks = 0;
      let closest = Number.POSITIVE_INFINITY;
      const s = launch(fxSunlike, near(fxSunlike, body, body ? 30 : 60, -1.9, 0.9, 1.2));
      flyUntil(s, HOLD, (now) => {
        if (ticks++ % 2) return false;
        const preview = previewOf(now);
        f.update(now, now, 1);
        power.update(last ?? now, now, f, preview, FRAME);
        last = now;
        text.mockClear();
        marks.begin(f);
        marks.draw(f, now, power, now.t, preview, new Float32Array(0), 0);
        const still = power.aside === 0 || power.aside === 1;
        if (!still && !moving) moves++;
        moving = !still;
        if (still)
          for (const [, x, y] of text.mock.calls)
            closest = Math.min(closest, Math.hypot(x - f.ship.x, y - f.ship.y) / f.px(1));
        return now.tSweep > 0.9 * now.stats.maxTetherAngle;
      });
      // A line that stops short of a star's heat may never spin fast enough to need it.
      if (body === 3) expect(moves).toBe(1);
      else expect(moves).toBeLessThanOrEqual(1);
      expect(closest).toBeGreaterThan(60);
      marks.dispose();
    }
  });

  it('dims the ring of a body that has given its best swing', () => {
    const f = new StageFrame(fxSunlike);
    const s = launch(fxSunlike, { x: 0, y: -200, w: 0.5, bearing: 0 });
    f.update(s, s, 1);
    const marks = new TransitMarks({ value: 0 });
    const ring = vi.spyOn(marks.rings, 'ring');
    const at = f.bodies[3]!;
    const alpha = () => {
      ring.mockClear();
      marks.begin(f);
      marks.draw(f, s, new SpinPower(), 0, null, new Float32Array(0), 0);
      const radius = f.ringRadius(fxSunlike.bodies[3]!, s);
      return ring.mock.calls.find(([, x, y, r]) => x === at.x && y === at.y && r === radius)![5]
        .alpha;
    };
    const fresh = alpha();
    s.bodyBest![3] = 2 * Math.atanh(Math.hypot(at.vx, at.vy));
    expect(alpha()).toBeLessThan(0.6 * fresh);
  });

  it('points out an unused body to go to next, and never the one it holds', () => {
    const s = launch(fxSunlike, near(fxSunlike, 2, 24, -1.9, 0.6, 1.2));
    const f = new StageFrame(fxSunlike);
    transitSim.step(s, HOLD);
    f.update(s, s, 1);
    const first = f.next;
    expect(first).toBeGreaterThan(0);
    expect(first).not.toBe(s.tBody);
    s.bodyBest![first] = 0.2;
    f.update(s, s, 1);
    expect(f.next).not.toBe(first);
  });

  it('labels a dock and turns its speed limit green once the ship is slow enough', () => {
    const spec = { ...fxDock, dock: { ...fxDock.dock!, maxRelBeta: 0.25 } };
    const marks = new TransitMarks({ value: 0 });
    const text = vi.spyOn(marks.glyphs, 'text');
    const limit = (w: number, x: number) => {
      const s = launch(spec, { x, y: 0, w, bearing: 0 });
      const f = new StageFrame(spec);
      f.update(s, s, 1);
      Object.assign(f.view, { x, y: 0 });
      text.mockClear();
      marks.begin(f);
      marks.draw(f, s, new SpinPower(), 0, null, new Float32Array(0), 0);
      expect(text.mock.calls.map(([t]) => t)).toContain('DINER');
      const [, tx, , , color] = text.mock.calls.find(([t]) => t === '<0.25')!;
      expect(Math.abs(tx - x)).toBeLessThan(f.view.halfWidth);
      return color;
    };
    expect(limit(1.2, 0)).toBe(GAME_COLORS.loss);
    expect(limit(0.02, 0)).toBe(GAME_COLORS.gain);
    // Out of sight: still inside the picture.
    limit(1.2, 900);
  });

  it('never sends the ship to a moon inside the ring it is holding, nor back where it came from', () => {
    const moon = fxSunlike.bodies.find((b) => (b.parent ?? 0) > 0)!;
    const home = moon.parent!;
    const s = launch(fxSunlike, near(fxSunlike, home, 20, -1.9, 0.6, 1.2));
    transitSim.step(s, HOLD);
    expect(s.tBody).toBe(home);
    const f = new StageFrame(fxSunlike);
    f.update(s, s, 1);
    const away = f.distanceTo(moon.id);
    expect(away).toBeGreaterThan(0);
    expect(f.next).not.toBe(moon.id);
    const free = launch(fxSunlike, near(fxSunlike, 3, 60, 0, 0.9, Math.PI / 2));
    const g = new StageFrame(fxSunlike);
    g.update(free, free, 1);
    expect(g.next).not.toBe(3);
  });
});
