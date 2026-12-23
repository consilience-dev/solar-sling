import type { BodyState, ReleasePreview, TransitState } from '@/contracts';
import { acos, atan2, atanh, clamp, cosh, hypot, sinh } from '@/core/dmath';

/** Where on the circle a release would be best, and how wide the window around it is. */
export interface SwingWindow {
  /** Angle around the body, rad from +x. */
  best: number;
  /** Half width in radians of the arc where a release grades as `quality` or better. 0 = no gain here. */
  half: number;
}

const TUNING = {
  minGain: 0.005,
  /** Rapidity shed in one release that counts as braking well. */
  brake: 0.15,
};

/**
 * The gain only depends on the angle between the release direction and the body's motion:
 * cosh(w) = cosh(a) cosh(phi) + sinh(a) sinh(phi) cos(angle), so the window can be solved exactly.
 * The sim grades the swing without the speed wound up by reeling in, so `a` leaves that out too.
 */
export function swingWindow(
  s: TransitState,
  body: BodyState,
  p: ReleasePreview,
  quality: number,
  out: SwingWindow,
): SwingWindow {
  // The tangent (-sin a, cos a) * tDir must equal (sin b, cos b).
  out.best = atan2(-s.tDir * Math.sin(p.bearingBest), s.tDir * Math.cos(p.bearingBest));
  out.half = 0;
  const phi = atanh(hypot(body.vx, body.vy));
  const wound = (s as { windUp?: number }).windUp ?? 0;
  const a = s.tWRel - wound;
  const gain = Math.min(a + phi, s.balance.run.maxW) - s.tWIn;
  const swing = sinh(a) * sinh(phi);
  if (gain > TUNING.minGain && swing > 1e-6) {
    const w = s.tWIn + gain * quality;
    out.half = acos(clamp((cosh(w) - cosh(a) * cosh(phi)) / swing, -1, 1));
  }
  return out;
}

/** -1..1: how good releasing now is, against the best this circle offers. When braking, losing speed is good. */
export function releaseGrade(p: ReleasePreview, wIn: number, braking = false): number {
  if (braking) return clamp(-p.dw / TUNING.brake, -1, 1);
  const scale = Math.max(p.wBest - wIn, TUNING.minGain * 4);
  return Math.abs(p.dw) < TUNING.minGain ? 0 : clamp(p.dw / scale, -1, 1);
}
