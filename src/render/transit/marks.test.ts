import { describe, expect, it, vi } from 'vitest';
import type { TransitState } from '@/contracts';
import { transit } from '@/sim';
import { TransitMarks } from './marks';
import { SpinPower } from './power';
import { flyUntil, HOLD, launch, near, previewOf } from './shots/flights';
import { StageFrame } from './stage';

const { fxSunlike } = transit;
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
});
