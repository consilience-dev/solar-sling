import type { BodySpec, BodyState, SystemSpec, TransitState } from '@/contracts';
import { DT, ShipMode } from '@/contracts';
import { clamp, lerp, wrapPi } from '@/core/dmath';
import { transit } from '@/sim';
import { type Point, shipPosition } from './interpolate';

const { bodyState, pickupPos } = transit.transitSim;

const TUNING = {
  referenceHeight: 1080,
  minUiScale: 0.62,
  /**
   * Choosing the next body: not beyond `reach` su, moving at least `minBeta`, and by detour. `coreward` weighs
   * the way out against staying near, `ahead` is the least cosine to the course in free flight, `nearer` the plain distance, and `keep` is how much better another must be.
   */
  next: { reach: 330, minBeta: 0.01, coreward: 0.5, nearer: 0.35, keep: 0.7, ahead: 0.5 },
};

/** Everything the drawing code needs about this instant, interpolated once per frame. */
export class StageFrame {
  t = 0;
  readonly bodies: BodyState[];
  readonly ship: Point = { x: 0, y: 0 };
  /** Unit direction of travel. While tethered: the direction a release would send the ship. */
  readonly heading: Point = { x: 0, y: 1 };
  beta = 0;
  w = 0;
  steer = 0;
  tethered = false;
  /** Body the button would grab right now, or -1. */
  eligible = -1;
  /** Best guess of the body to swing around after this one: near, unused, and on the way. -1 = none. */
  next = -1;
  /** System units per canvas pixel. */
  suPerPx = 0.1;
  uiScale = 1;
  /** Drawn radius of the saucer, su. Marks start outside it. */
  shipRadius = 1;
  viewHeight = 110;
  /** What the camera shows, su. */
  readonly view = { x: 0, y: 0, halfWidth: 100, halfHeight: 55 };
  private readonly pickup = new Float64Array(2);

  constructor(readonly spec: SystemSpec) {
    this.bodies = spec.bodies.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 }));
  }

  setView(viewHeight: number, heightPx: number): void {
    this.viewHeight = viewHeight;
    this.suPerPx = viewHeight / heightPx;
    this.uiScale = Math.max(TUNING.minUiScale, heightPx / TUNING.referenceHeight);
  }
  setCentre(x: number, y: number, aspect: number): void {
    this.view.x = x;
    this.view.y = y;
    this.view.halfHeight = this.viewHeight / 2;
    this.view.halfWidth = this.view.halfHeight * aspect;
  }
  /** Length in su of `n` pixels on a 1080 line screen. */
  px(n: number): number {
    return n * this.uiScale * this.suPerPx;
  }

  update(prev: TransitState, curr: TransitState, alpha: number): void {
    const { spec, bodies } = this;
    this.t = lerp(prev.t, curr.t, alpha);
    for (let i = 0; i < bodies.length; i++) bodyState(spec, i, this.t, bodies[i]!);
    shipPosition(prev, curr, alpha, this.bodyAt, this.ship);

    this.w = lerp(prev.w, curr.w, alpha);
    this.beta = Math.tanh(this.w);
    const bearing = prev.bearing + wrapPi(curr.bearing - prev.bearing) * alpha;
    this.heading.x = Math.sin(bearing);
    this.heading.y = Math.cos(bearing);
    this.tethered = curr.mode === ShipMode.Tethered;
    this.steer = this.tethered ? 0 : steerFrom(prev, curr);
    this.eligible = this.tethered ? -1 : this.findEligible(curr);
    this.next = this.findNext(curr);
  }

  readonly bodyAt = (id: number, t: number, out: Point): Point => {
    const at = t === this.t ? this.bodies[id]! : bodyState(this.spec, id, t, scratch);
    out.x = at.x;
    out.y = at.y;
    return out;
  };

  pickupAt(id: number): Float64Array {
    return pickupPos(this.spec, id, this.t, this.pickup);
  }

  ringRadius(body: BodySpec, s: TransitState): number {
    return body.anchor ? body.anchor.ringRadius * s.stats.anchorRingMul : 0;
  }

  /** The core where a tether cannot start. It breathes with a pulsating star. */
  coreRadius(body: BodySpec): number {
    return body.anchor
      ? (body.anchor.minRadius * this.bodies[body.id]!.radius) / Math.max(body.radius, 1e-6)
      : 0;
  }

  distanceTo(id: number): number {
    const b = this.bodies[id]!;
    return Math.hypot(this.ship.x - b.x, this.ship.y - b.y);
  }

  /** How far out of the way a body is, or Infinity where swinging around it next makes no sense. */
  private detour(body: BodySpec, s: TransitState): number {
    const T = TUNING.next;
    const from = this.tethered ? s.tBody : s.sweepBody;
    const docks = this.spec.dock?.body === body.id;
    const at = this.bodies[body.id]!;
    if (!body.anchor || body.id === from) return Number.POSITIVE_INFINITY;
    // Where the goal is a dock, no other ring is worth pointing at.
    const { dock } = this.spec;
    if (dock && !docks) return Number.POSITIVE_INFINITY;
    if (!docks && ((s.bodyBest?.[body.id] ?? 0) > 0 || Math.hypot(at.vx, at.vy) < T.minBeta))
      return Number.POSITIVE_INFINITY;
    const origin = this.tethered ? this.bodies[s.tBody]! : this.ship;
    const dx = at.x - origin.x;
    const dy = at.y - origin.y;
    const d = Math.hypot(dx, dy);
    if (d > T.reach) return Number.POSITIVE_INFINITY;
    // A moon inside the ring of the body being held is a hop, not a way on.
    if (this.tethered && d < this.ringRadius(this.spec.bodies[s.tBody]!, s))
      return Number.POSITIVE_INFINITY;
    // On the line any direction is open, and the way out is up. In flight it is the way the ship is going.
    const along = this.tethered ? dy * T.coreward : dx * this.heading.x + dy * this.heading.y;
    if (!this.tethered && along < T.ahead * d) return Number.POSITIVE_INFINITY;
    return d - along + T.nearer * d;
  }

  /** Keeps its choice until another body is clearly better, so the highlight does not flicker. */
  private findNext(s: TransitState): number {
    const kept = this.spec.bodies[this.next];
    let best = kept ? this.detour(kept, s) : Number.POSITIVE_INFINITY;
    let id = Number.isFinite(best) ? this.next : -1;
    best *= TUNING.next.keep;
    for (const body of this.spec.bodies) {
      const cost = this.detour(body, s);
      if (cost >= best) continue;
      best = cost;
      id = body.id;
    }
    return id;
  }

  /** Same choice as the sim, 03-transit-spec section 6.1. */
  private findEligible(s: TransitState): number {
    let best = -1;
    let bestShare = Number.POSITIVE_INFINITY;
    for (const body of this.spec.bodies) {
      if (!body.anchor) continue;
      const d = this.distanceTo(body.id);
      const ring = this.ringRadius(body, s);
      if (d < this.coreRadius(body) || d > ring || d / ring >= bestShare) continue;
      best = body.id;
      bestShare = d / ring;
    }
    return best;
  }
}

const scratch: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** The state holds no steering input, so this reads it back from how the ship turned. */
export function steerFrom(prev: TransitState, curr: TransitState): number {
  const turn = wrapPi(curr.bearing - prev.bearing);
  // Force fields bend the path too. Scooping can hide the fuel burned, so only ask for it where they exist.
  if (curr.spec.fields.length > 0 && curr.res.fuel >= prev.res.fuel) return 0;
  const { steerRate, steerMassK } = curr.balance.transit;
  const full = (steerRate * curr.stats.steerRateMul * DT) / (1 + steerMassK * curr.w);
  // Anything sharper than full steering is a bounce.
  return Math.abs(turn) > 2 * full ? 0 : clamp(turn / full, -1, 1);
}
