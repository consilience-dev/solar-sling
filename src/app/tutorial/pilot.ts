import type {
  BodySpec,
  BodyState,
  PickupSpec,
  ReleasePreview,
  TransitInput,
  TransitSimApi,
  TransitState,
} from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';

const TUNING = {
  /** Rounds of "where will it be when we get there". */
  interceptRounds: 5,
  /** Heading errors below this, rad, are left alone. */
  deadBand: 0.01,
  /** Ticks between the release moments that are tried, and between points of the ghost line. */
  stride: 6,
  /** Longest look ahead for an engage or a release, ticks. */
  maxCoast: 900,
  /** Seconds of flight after the release that the ghost line shows. */
  ghostSeconds: 1.6,
  /** Weight of flying the wanted way against speed gained, per radian. */
  bearingWeight: 0.6,
  /** Worth of sweeping up all the loot, against letting go at the best moment. */
  lootWeight: 1,
  /** Price of each second on the line, so that the pilot does not dawdle. */
  secondWeight: 0.05,
  /** The reel is at full power this far from the wanted radius, as a share of it. */
  reelBand: 0.08,
  /** The pilot lets go before the line has turned this share of its limit. */
  sweepShare: 0.95,
};

const body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where to pass a body: `miss` su from its centre, keeping it on this side of the ship. */
export interface Pass {
  body: number;
  miss: number;
  keep: 'left' | 'right';
}

/** Distance from the ship to a body's centre. */
export function distanceTo(sim: TransitSimApi, s: TransitState, id: number): number {
  const b = sim.bodyState(s.spec, id, s.t, body);
  return Math.hypot(b.x - s.x, b.y - s.y);
}

/** True when pressing the anchor now would take hold of this body: in its ring, and no deeper in another. */
export function canGrab(sim: TransitSimApi, s: TransitState, id: number): boolean {
  /** How far into its ring, as the simulation chooses between rings: 1 at the edge, 0 at the centre. */
  const depth = ({ id: other, anchor }: BodySpec) =>
    anchor
      ? distanceTo(sim, s, other) / (anchor.ringRadius * s.stats.anchorRingMul)
      : Number.POSITIVE_INFINITY;
  const wanted = depth(s.spec.bodies[id]!);
  return wanted <= 1 && s.spec.bodies.every((b) => b.id === id || depth(b) > wanted);
}

/** Bodies whose rings the ship crosses if nobody touches the controls, in the order it meets them. */
export function ringsAhead(sim: TransitSimApi, from: TransitState): BodySpec[] {
  const s = sim.clone(from);
  const input: TransitInput = { anchor: false, steer: 0, boost: false, reel: 0 };
  const met = new Set<BodySpec>();
  for (let ticks = 0; ticks < TUNING.maxCoast && s.outcome === null; ticks++) {
    sim.step(s, input);
    for (const b of s.spec.bodies) if (!met.has(b) && canGrab(sim, s, b.id)) met.add(b);
  }
  return [...met];
}

/** Bearing of the straight course that passes a moving body as asked. */
export function interceptBearing(sim: TransitSimApi, s: TransitState, pass: Pass): number {
  const speed = C_SU * Math.tanh(s.w);
  const side = pass.keep === 'left' ? 1 : -1;
  let bearing = s.bearing;
  let seconds = 0;
  for (let i = 0; i < TUNING.interceptRounds; i++) {
    const b = sim.bodyState(s.spec, pass.body, s.t + seconds, body);
    // The ship's right is (cos, -sin) of its bearing.
    const dx = b.x + side * pass.miss * Math.cos(bearing) - s.x;
    const dy = b.y - side * pass.miss * Math.sin(bearing) - s.y;
    bearing = Math.atan2(dx, dy);
    seconds = Math.hypot(dx, dy) / speed;
  }
  return bearing;
}

/** Steering, -1..1, that turns the ship toward a bearing without overshooting. */
export function steerToward(s: TransitState, bearing: number): number {
  const error = wrapPi(bearing - s.bearing);
  if (Math.abs(error) < TUNING.deadBand) return 0;
  const { steerRate, steerMassK } = s.balance.transit;
  const perTick = ((steerRate * s.stats.steerRateMul) / (1 + steerMassK * s.w)) * DT;
  return Math.max(-1, Math.min(1, error / perTick));
}

/** Reel, -1..1, that brings the line to a length and keeps it there against the automatic reel-in. */
function reelToward(s: TransitState, radius: number): number {
  const { reelAuto, reelK } = s.balance.transit;
  const error = (s.tRadius - radius) / (radius * TUNING.reelBand);
  return Math.max(-1, Math.min(1, error - reelAuto / reelK));
}

/** The reel of the pilot: along the loot at `radius` while there is any, then all the way in for speed. */
export function pilotReel(s: TransitState, radius: number | null): number {
  if (radius === null || s.mode !== ShipMode.Tethered) return 0;
  return lootAt(s, s.tBody, radius) > 0 ? reelToward(s, radius) : 0;
}

/** A swing worked out from a given moment. Ticks count from that moment. */
export interface Swing {
  body: number;
  /** The moment, as a tick of the simulation. */
  from: number;
  engage: number;
  release: number;
  radius: number | null;
  /** Ticks between two points of the path. */
  stride: number;
  /**
   * x, y pairs measured from the body: the way to the ring, around, and on after letting go. The body moves,
   * so only seen from there is the swing a circle, which is also what the player sees.
   */
  path: number[];
  /** Index of the point where the anchor lets go. */
  releasePoint: number;
}

export interface SwingGoal {
  body: number;
  /** Turn at least this far before letting go, rad. */
  minSweep: number;
  /** Fly along the loot at this distance from the body, or null to let the line reel in by itself. */
  radius: number | null;
  /** The way to leave, seen from the state at the moment of release. */
  leave(s: TransitState): number;
}

/**
 * The swing a good pilot would fly from `from`, solved by trying every release on a copy. Working from the
 * real state keeps it true wherever the ship is and however the system is laid out.
 */
export function solveSwing(sim: TransitSimApi, from: TransitState, goal: SwingGoal): Swing | null {
  const s = sim.clone(from);
  const input: TransitInput = { anchor: false, steer: 0, boost: false, reel: 0 };
  const path: number[] = [];
  const push = (x: number, y: number, t: number) => {
    const b = sim.bodyState(s.spec, goal.body, t, body);
    path.push(x - b.x, y - b.y);
  };
  const track = () => {
    if ((s.tick - from.tick) % TUNING.stride === 0) push(s.x, s.y, s.t);
  };
  track();
  for (let ticks = 0; s.mode !== ShipMode.Tethered; ticks++) {
    if (ticks > TUNING.maxCoast || s.outcome !== null) return null;
    input.anchor = canGrab(sim, s, goal.body);
    sim.step(s, input);
    track();
  }
  if (s.tBody !== goal.body) return null;
  const engage = s.tick - from.tick - 1;

  const preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  let best: { state: TransitState; score: number; points: number } | null = null;
  const { radius } = goal;
  const loot = radius === null ? 0 : lootAt(s, goal.body, radius);
  const start = s.t;
  const limit = s.stats.maxTetherAngle * TUNING.sweepShare;
  while (s.mode === ShipMode.Tethered && s.outcome === null && s.tSweep < limit) {
    if ((s.tick - from.tick) % TUNING.stride === 0 && s.tSweep >= goal.minSweep) {
      sim.releasePreview(s, preview);
      const off = Math.abs(wrapPi(preview.bearing - goal.leave(s)));
      const swept = radius === null || loot === 0 ? 0 : 1 - lootAt(s, goal.body, radius) / loot;
      const score =
        releaseShare(s, preview) -
        TUNING.bearingWeight * off +
        TUNING.lootWeight * swept -
        TUNING.secondWeight * (s.t - start);
      if (!best || score > best.score) best = { state: sim.clone(s), score, points: path.length };
    }
    input.reel = pilotReel(s, radius);
    sim.step(s, input);
    track();
  }
  if (!best) return null;
  path.length = best.points;
  const ahead = new Float32Array(2 * Math.ceil(TUNING.ghostSeconds / DT / TUNING.stride));
  const count = sim.predict(best.state, TUNING.ghostSeconds, TUNING.stride, ahead);
  const releasePoint = path.length / 2 - 1;
  for (let i = 0; i < count; i++)
    push(ahead[2 * i]!, ahead[2 * i + 1]!, best.state.t + (i + 1) * TUNING.stride * DT);
  return {
    body: goal.body,
    from: from.tick,
    engage,
    release: best.state.tick - from.tick,
    radius: goal.radius,
    stride: TUNING.stride,
    path,
    releasePoint,
  };
}

/** Gain of letting go now as a share of the best on this circle, as the sim grades it. */
export function releaseShare(s: TransitState, { w, wBest }: ReleasePreview): number {
  const best = wBest - s.tWIn;
  if (best > 1e-6) return (w - s.tWIn) / best;
  return w >= s.tWIn ? 1 : 0;
}

/** Pickups that still circle a body. */
export function lootAround(s: TransitState, id: number): readonly PickupSpec[] {
  return s.spec.pickups.filter((p, i) => p.body === id && s.pickupTaken[i] === 0);
}

const lootAt = (s: TransitState, id: number, radius: number) =>
  lootAround(s, id).filter((p) => p.r === radius).length;

/** Distance from the body at which most of its loot lies; the outer one if two are equal. */
export function lootRadius(loot: readonly PickupSpec[]): number | null {
  const counts = new Map<number, number>();
  for (const { r } of loot) counts.set(r, (counts.get(r) ?? 0) + 1);
  let best: number | null = null;
  for (const [r, n] of counts) {
    const most = best === null ? 0 : counts.get(best)!;
    if (n > most || (n === most && r > best!)) best = r;
  }
  return best;
}
