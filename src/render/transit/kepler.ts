import type { BodySpec } from '@/contracts';
import { cos, sin } from '@/core/dmath';

const TUNING = { newtonSteps: 6 };

/** The sim gives positions; drawing the orbit line also needs where on the ellipse the body is. */
export function eccentricAnomaly({ orbit: o }: BodySpec, t: number): number {
  if (!o) return 0;
  const m = o.meanAnomaly0 + (2 * Math.PI * t) / o.period;
  let e = m + o.e * sin(m);
  for (let i = 0; i < TUNING.newtonSteps; i++) e -= (e - o.e * sin(e) - m) / (1 - o.e * cos(e));
  return e;
}
