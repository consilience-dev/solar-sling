import type {
  BodyState,
  ReleasePreview,
  SystemSpec,
  TransitInput,
  TransitState,
} from '@/contracts';
import { DEFAULT_BALANCE, DT, ShipMode } from '@/contracts';
import { clamp, sinh } from '@/core/dmath';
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
  /** Used until the sim reels by itself: line lost per second, and rapidity won per halving-like step. */
  reel: 0.3,
  wind: 0.1,
};

/** Values the picture needs that no flight here has earned. */
export interface Extras {
  combo?: number;
  comboTimer?: number;
  dwEarned?: number;
}
interface Wound extends Extras {
  windUp?: number;
  visitMinR?: number;
}

/**
 * The reel-in and wind-up rules of 03-transit-spec section 6.3, for a sim that does not have them yet.
 * A sim that fills in `windUp` is left alone.
 */
const nativeReel = 'windUp' in launchProbe();
function launchProbe(): TransitState {
  const { ship, run } = DEFAULT_BALANCE;
  return transitSim.create(
    transit.fxSunlike,
    { lane: 1, w: 0.5 },
    ship,
    run.start,
    DEFAULT_BALANCE,
  );
}
function reelIn(s: TransitState & Wound): void {
  if (nativeReel) return;
  const body = s.spec.bodies[s.tBody];
  if (s.mode !== ShipMode.Tethered || !body?.anchor) {
    s.windUp = 0;
    s.visitMinR = undefined;
    return;
  }
  const from = Math.min(s.tRadius, s.visitMinR ?? s.tRadius);
  const { minRadius, ringRadius } = body.anchor;
  const to = clamp(s.tRadius * (1 - TUNING.reel * DT), minRadius, ringRadius);
  const gain = TUNING.wind * Math.log(from / to);
  s.tWRel += gain;
  s.windUp = (s.windUp ?? 0) + gain;
  s.visitMinR = to;
  s.tRadius = to;
}

/** A copy that keeps the fields above, which an older sim does not know. */
export function snapshot(s: TransitState & Wound): TransitState & Wound {
  const c: TransitState & Wound = transitSim.clone(s);
  if (!nativeReel) c.windUp = s.windUp;
  return c;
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
    reelIn(s);
    if (done(s, previewOf(s))) return { prev, curr: s };
    if (s.outcome) break;
  }
  throw new Error('the flight ended before the moment the shot wants');
}
