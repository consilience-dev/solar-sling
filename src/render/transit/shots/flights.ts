import type {
  BodyState,
  ReleasePreview,
  SystemSpec,
  TransitInput,
  TransitState,
} from '@/contracts';
import { DEFAULT_BALANCE, DT } from '@/contracts';
import { sinh } from '@/core/dmath';
import { transit } from '@/sim';

/** Real moments of flight for shots and tests: the sim flies them, nothing is posed by hand. */

export const { transitSim } = transit;
export const COAST: TransitInput = { anchor: false, steer: 0, boost: false };
export const HOLD: TransitInput = { anchor: true, steer: 0, boost: false };

export interface Start {
  x: number;
  y: number;
  w: number;
  /** Direction of travel, rad from +y toward +x. */
  bearing: number;
  t?: number;
}

export function launch(spec: SystemSpec, at: Start): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  const s = transitSim.create(spec, { lane: 1, w: at.w }, ship, run.start, DEFAULT_BALANCE);
  s.t = at.t ?? 2;
  s.x = at.x;
  s.y = at.y;
  s.px = sinh(at.w) * Math.sin(at.bearing);
  s.py = sinh(at.w) * Math.cos(at.bearing);
  s.bearing = at.bearing;
  return s;
}

export function bodyAt(spec: SystemSpec, id: number, t = 2): BodyState {
  return transitSim.bodyState(spec, id, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
}

/** A start at `distance` from a body, seen from it at `angle` (rad from +x), flying on `bearing`. */
export function near(
  spec: SystemSpec,
  id: number,
  distance: number,
  angle: number,
  w: number,
  bearing: number,
): Start {
  const b = bodyAt(spec, id);
  return { x: b.x + distance * Math.cos(angle), y: b.y + distance * Math.sin(angle), w, bearing };
}

/** Bearing of a body's motion, turned by `off`. Swings that start along it can only lose speed. */
export function motionOf(spec: SystemSpec, id: number, off = 0): number {
  const b = bodyAt(spec, id);
  return Math.atan2(b.vx, b.vy) + off;
}

export const previewOf = (s: TransitState): ReleasePreview | null => {
  const p: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  return transitSim.releasePreview(s, p) ? p : null;
};

const TUNING = {
  maxSeconds: 20,
};

/** Values the picture needs that no flight here has earned. */
export interface Extras {
  combo?: number;
  comboTimer?: number;
  dwEarned?: number;
  /** Best swing so far around each body. */
  bodyBest?: number[];
}

/** Holds one input until `done`. Returns the last two states, as the app would pass them to the view. */
export function flyUntil(
  s: TransitState,
  input: TransitInput,
  done: (s: TransitState, preview: ReleasePreview | null) => boolean,
): { prev: TransitState; curr: TransitState } {
  const prev = transitSim.clone(s);
  for (let i = 0; i < TUNING.maxSeconds / DT; i++) {
    transitSim.copyInto(prev, s);
    transitSim.step(s, input);
    if (done(s, previewOf(s))) return { prev, curr: s };
    if (s.outcome) break;
  }
  throw new Error('the flight ended before the moment the shot wants');
}
