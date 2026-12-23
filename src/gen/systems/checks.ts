/** Fairness checks on top of validateSpec: what makes a stage playable rather than merely well formed. */
import type { Vec2 } from '@/contracts/math';
import type { BodySpec, FieldSpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, cos, hypot, lerp, sin, sinh, TAU, wrapPi } from '@/core';
import { parEntryW } from './kit';
import { lootBudget, lootTotals } from './pickups';
import { bodyPos, radialExtent } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

const TUNING = {
  /** Instants tested over one period of the slower body of a pair. */
  overlapSamples: 64,
  /** Distance flown between two collision tests, su. */
  laneStep: 1,
  /** Extra clearance that makes up for testing between steps. */
  laneMargin: 0.6,
  /** A drifting ship that has not left by then counts as stuck. */
  maxLaneSeconds: 240,
};

/** The topmost ancestor that moves, so that a planet and its moons count as one orbit. */
function orbitGroup(bodies: readonly BodySpec[], id: number): number {
  let top = id;
  for (let i = id; i >= 0; i = bodies[i]!.parent) if (bodies[i]!.orbit) top = i;
  return top;
}

const maxRadius = (b: BodySpec): number => b.radius * (1 + (b.pulsation?.amplitude ?? 0));

function slowerPeriod(bodies: readonly BodySpec[], a: number, b: number): number {
  let period = 0;
  for (const id of [a, b]) {
    for (let i = id; i >= 0; i = bodies[i]!.parent) {
      period = Math.max(period, bodies[i]!.orbit?.period ?? 0);
    }
  }
  return period;
}

/** Closest approach of two bodies over one period of the slower one. */
export function closestApproach(bodies: readonly BodySpec[], a: number, b: number): number {
  const period = slowerPeriod(bodies, a, b);
  const pa: Vec2 = { x: 0, y: 0 };
  const pb: Vec2 = { x: 0, y: 0 };
  let best = Number.POSITIVE_INFINITY;
  const n = period > 0 ? TUNING.overlapSamples : 1;
  for (let i = 0; i < n; i++) {
    const t = (period * i) / n;
    bodyPos(bodies, a, t, pa);
    bodyPos(bodies, b, t, pb);
    best = Math.min(best, hypot(pa.x - pb.x, pa.y - pb.y));
  }
  return best;
}

export interface OverlapOptions {
  /** Pairs of body ids whose anchor rings may overlap by design. */
  allowRings?: ReadonlyArray<readonly [number, number]>;
}

function overlapProblems(spec: SystemSpec, opts: OverlapOptions): string[] {
  const bad: string[] = [];
  const { bodies } = spec;
  const extents = bodies.map((b) => radialExtent(bodies, b.id));
  for (const a of bodies) {
    for (const b of bodies) {
      if (b.id <= a.id) continue;
      const solid = a.collide === 'none' || b.collide === 'none' ? 0 : maxRadius(a) + maxRadius(b);
      const allowed = opts.allowRings?.some(
        ([x, y]) => (x === a.id && y === b.id) || (x === b.id && y === a.id),
      );
      const sameOrbit = orbitGroup(bodies, a.id) === orbitGroup(bodies, b.id);
      const rings =
        a.anchor && b.anchor && !sameOrbit && !allowed
          ? a.anchor.ringRadius + b.anchor.ringRadius
          : 0;
      const need = Math.max(solid, rings);
      const ea = extents[a.id]!;
      const eb = extents[b.id]!;
      if (Math.max(ea.lo - eb.hi, eb.lo - ea.hi) >= need) continue;
      const near = closestApproach(bodies, a.id, b.id);
      if (near < solid) bad.push(`${a.name} and ${b.name} collide`);
      else if (near < rings) bad.push(`the anchor rings of ${a.name} and ${b.name} overlap`);
    }
  }
  return bad;
}

/** Pickups must not hide inside a body, at any time. */
function pickupProblems(spec: SystemSpec): string[] {
  const bad: string[] = [];
  const { bodies } = spec;
  for (const k of spec.pickups) {
    const around = k.body >= 0 ? radialExtent(bodies, k.body) : { lo: 0, hi: 0 };
    const lo = Math.max(0, around.lo - k.r, k.r - around.hi);
    const hi = around.hi + k.r;
    if (hi > spec.radius) bad.push(`pickup ${k.id} leaves the stage`);
    for (const b of bodies) {
      if (b.collide === 'none') continue;
      const reach = maxRadius(b) + SHIP_RADIUS_SU;
      let near: number;
      if (b.id === k.body) near = k.r;
      else if (b.parent === k.body && b.orbit) near = Math.abs(b.orbit.a - k.r);
      else {
        const e = radialExtent(bodies, b.id);
        near = Math.max(e.lo - hi, lo - e.hi);
      }
      if (near < reach) bad.push(`pickup ${k.id} is inside ${b.name}`);
    }
  }
  return bad;
}

function lootProblems(spec: SystemSpec, p: GenParams): string[] {
  const budget = lootBudget(p);
  const totals = lootTotals(spec);
  const bad: string[] = [];
  for (const kind of ['fuel', 'snacks', 'scrap', 'exotic', 'boost'] as const) {
    const want = budget[kind] ?? 0;
    const have = totals[kind] ?? 0;
    if (Math.abs(have - want) > TABLES.loot.tolerance * want + 1e-9) {
      bad.push(`${kind} on offer is ${have.toFixed(2)}, par is ${want.toFixed(2)}`);
    }
  }
  return bad;
}

function hazardHits(spec: SystemSpec, h: HazardSpec, x: number, y: number, t: number): boolean {
  const c = bodyPos(spec.bodies, h.body, t, { x: 0, y: 0 });
  const dx = x - c.x;
  const dy = y - c.y;
  const d = hypot(dx, dy);
  const reach = SHIP_RADIUS_SU + TUNING.laneMargin;
  const off = (angle: number) => Math.abs(wrapPi(atan2(dy, dx) - angle));
  switch (h.kind) {
    case 'beam': {
      if (d < h.innerRadius - reach || d > h.length + reach) return false;
      for (let i = 0; i < h.count; i++) {
        const angle = h.phase0 + h.angVel * t + (i * TAU) / h.count;
        if (off(angle) <= h.halfWidth + reach / d) return true;
      }
      return false;
    }
    case 'flare':
      return h.events.some((e) => {
        const front = spec.bodies[h.body]!.radius + e.speed * (t - e.t0);
        return (
          t >= e.t0 &&
          front <= e.range + e.thickness &&
          Math.abs(d - front) <= e.thickness / 2 + reach &&
          off(e.angle) <= e.halfWidth
        );
      });
    case 'belt':
      return h.rocks.some((rock) => {
        if (Math.abs(d - rock.r) > rock.radius + reach) return false;
        const ratio = h.rRef / rock.r;
        const angle = rock.angle0 + h.dir * h.angVelRef * ratio * Math.sqrt(ratio) * t;
        const rx = rock.r * cos(angle) - dx;
        const ry = rock.r * sin(angle) - dy;
        return hypot(rx, ry) <= rock.radius + reach;
      });
    // Shells and jets push and heat but do no damage by themselves.
    default:
      return false;
  }
}

function applyField(spec: SystemSpec, f: FieldSpec, s: Vec2, p: Vec2, t: number, dt: number): void {
  const c = bodyPos(spec.bodies, f.body, t, { x: 0, y: 0 });
  const dx = s.x - c.x;
  const dy = s.y - c.y;
  const d = Math.max(hypot(dx, dy), 1e-6);
  let push = 0;
  if (f.kind === 'gravity') {
    if (d <= f.maxRadius) push = -f.mu / (d * d + f.soft * f.soft);
  } else if (f.kind === 'wind') {
    if (d < f.radius) push = f.strength * (1 - d / f.radius);
  } else if (f.kind === 'gwave') {
    if (d <= f.radius) {
      push = f.amplitude * cos(2 * (atan2(dy, dx) - f.omega * t) + (TAU * d) / f.wavelength);
    }
  } else if (d >= f.inner && d <= f.outer) {
    p.x *= 1 - f.k * dt;
    p.y *= 1 - f.k * dt;
  }
  p.x += (push * dx * dt) / d;
  p.y += (push * dy * dt) / d;
}

/**
 * Flies a lane with no input. True when the ship leaves the stage without touching a body, a beam, a
 * flare or a rock. A coarse stand-in for the Transit sim that is fast enough to run on every layout.
 */
export function laneIsClear(spec: SystemSpec, lane: number, w: number): boolean {
  const { bodies, radius } = spec;
  const x0 = spec.entryLanes[lane]!.offset;
  const s: Vec2 = { x: x0, y: TABLES.stage.entryInset - Math.sqrt(radius * radius - x0 * x0) };
  const p: Vec2 = { x: 0, y: sinh(w) };
  const extents = bodies.map((b) => radialExtent(bodies, b.id));
  const at: Vec2 = { x: 0, y: 0 };
  for (let t = 0; t < TUNING.maxLaneSeconds; ) {
    const beta = 1 / Math.sqrt(1 + p.x * p.x + p.y * p.y);
    const speed = C_SU * beta * hypot(p.x, p.y);
    const dt = TUNING.laneStep / Math.max(speed, TUNING.laneStep);
    for (const f of spec.fields) applyField(spec, f, s, p, t, dt);
    t += dt;
    s.x += C_SU * beta * p.x * dt;
    s.y += C_SU * beta * p.y * dt;
    const d = hypot(s.x, s.y);
    if (d >= radius) return true;
    for (const b of bodies) {
      if (b.collide === 'none') continue;
      const reach = maxRadius(b) + SHIP_RADIUS_SU + TUNING.laneMargin;
      const e = extents[b.id]!;
      if (d < e.lo - reach || d > e.hi + reach) continue;
      bodyPos(bodies, b.id, t, at);
      if (hypot(at.x - s.x, at.y - s.y) <= reach) return false;
    }
    for (const h of spec.hazards) if (hazardHits(spec, h, s.x, s.y, t)) return false;
  }
  return false;
}

/** Entry rapidities a stage must cope with. */
export function entryRapidities(p: Pick<GenParams, 'balance' | 'node'>): number[] {
  const { below, above, samples } = TABLES.entryW;
  const { minW, maxW } = p.balance.run;
  const par = parEntryW(p);
  return Array.from({ length: samples }, (_, i) =>
    clamp(par + lerp(-below, above, i / (samples - 1)), minW, maxW),
  );
}

/** A lane that is safe with no input at every entry speed, or -1. */
export function passThroughLane(spec: SystemSpec, p: Pick<GenParams, 'balance' | 'node'>): number {
  const speeds = entryRapidities(p);
  return spec.entryLanes.findIndex((_, lane) => speeds.every((w) => laneIsClear(spec, lane, w)));
}

export interface CheckOptions extends OverlapOptions {
  /** The finale has no way through: it ends at the diner. */
  noPassThrough?: boolean;
}

export function checkSystem(spec: SystemSpec, p: GenParams, opts: CheckOptions = {}): string[] {
  const bad = [...overlapProblems(spec, opts), ...pickupProblems(spec), ...lootProblems(spec, p)];
  if (bad.length === 0 && !opts.noPassThrough && passThroughLane(spec, p) < 0) {
    bad.push('no entry lane is safe without input');
  }
  return bad;
}
