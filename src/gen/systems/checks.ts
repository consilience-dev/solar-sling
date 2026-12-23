/** Fairness checks on top of validateSpec: what makes a stage playable rather than merely well formed. */
import { DEFAULT_BALANCE } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { Vec2 } from '@/contracts/math';
import type { BodySpec, FieldSpec, HazardSpec, SystemSpec } from '@/contracts/system';
import type { BodyState } from '@/contracts/transit';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import {
  atan2,
  atanh,
  clamp,
  cos,
  derive,
  hypot,
  lerp,
  makeRng,
  sin,
  sinh,
  TAU,
  tanh,
  wrapPi,
} from '@/core';
import { transitSim, validateSpec } from '@/sim/transit';
import { parEntryW } from './kit';
import { lootBudget, lootTotals } from './pickups';
import { closestApproach, maxRadius, radialExtent } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

export { closestApproach };

const { bodyState } = transitSim;
const scratch: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
const still = (): BodyState => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

const TUNING = {
  /** Shortest distance flown between two collision tests, su. Longer steps are taken in clear space. */
  laneStep: 1,
  /** Longest step inside a force field, su. The path bends too much for more. */
  fieldStep: 4,
  /** No body moves faster than this. */
  bodyBeta: 0.6,
  /** Distance between two tests for something to swing around, su. */
  swingStep: 4,
  /** Extra clearance that makes up for testing between steps. */
  laneMargin: 0.6,
  /** A drifting ship that has not left by then counts as stuck. */
  maxLaneSeconds: 240,
  /** Turns of a fixed layout that are tried, and the step between them, rad. */
  turns: 12,
  turnStep: 0.5,
  /** Chain layouts tried before the fixed one. */
  fallbackSeeds: 24,
};

/** The topmost ancestor that moves, so that a planet and its moons count as one orbit. */
function orbitGroup(bodies: readonly BodySpec[], id: number): number {
  let top = id;
  for (let i = id; i >= 0; i = bodies[i]!.parent) if (bodies[i]!.orbit) top = i;
  return top;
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
      const near = closestApproach(spec, a.id, b.id);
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
  const known = new Map<number, number>();
  const approach = (a: number, b: number): number => {
    const key = a * bodies.length + b;
    const near = known.get(key) ?? closestApproach(spec, a, b);
    known.set(key, near);
    return near;
  };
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
        // The distances from the origin overlap: compare with the host body itself.
        if (near < reach && k.body >= 0) near = approach(k.body, b.id) - k.r;
      }
      if (near < reach) bad.push(`pickup ${k.id} is inside ${b.name}`);
    }
  }
  return bad;
}

function lootProblems(spec: SystemSpec, p: GenParams, opts: CheckOptions): string[] {
  const budget = lootBudget(p);
  const totals = lootTotals(spec);
  const bad: string[] = [];
  for (const k of spec.pickups) {
    if (k.kind === 'snacks' && k.amount !== 1) bad.push(`snack pod ${k.id} is not worth exactly 1`);
  }
  for (const kind of ['fuel', 'snacks', 'scrap', 'exotic', 'boost'] as const) {
    const want = budget[kind] ?? 0;
    const have = totals[kind] ?? 0;
    if (opts.extraFuel && kind === 'fuel' && have > want) continue;
    if (Math.abs(have - want) > TABLES.loot.tolerance * want + 1e-9) {
      bad.push(`${kind} on offer is ${have.toFixed(2)}, par is ${want.toFixed(2)}`);
    }
  }
  return bad;
}

function hazardHits(spec: SystemSpec, h: HazardSpec, x: number, y: number, t: number): boolean {
  const c = bodyState(spec, h.body, t, scratch);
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
    // Shells and jets only push and heat: see hazardHeat.
    default:
      return false;
  }
}

/** Heat per second from jets and shells at a point. */
function hazardHeat(spec: SystemSpec, h: HazardSpec, x: number, y: number, t: number): number {
  if (h.kind !== 'jet' && h.kind !== 'shell') return 0;
  const c = bodyState(spec, h.body, t, scratch);
  const dx = x - c.x;
  const dy = y - c.y;
  const d = hypot(dx, dy);
  if (h.kind === 'shell') {
    const front = h.speed * (t - h.t0);
    const inside = front > 0 && front < h.maxRadius && Math.abs(d - front) <= h.thickness / 2;
    return inside ? h.heat : 0;
  }
  const off = Math.abs(wrapPi(atan2(dy, dx) - h.angle));
  return d >= h.innerRadius && d <= h.length && off <= h.halfWidth ? h.heatRate : 0;
}

function applyField(spec: SystemSpec, f: FieldSpec, s: Vec2, p: Vec2, t: number, dt: number): void {
  const c = bodyState(spec, f.body, t, still());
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

/** Distances from the hazard's body between which it can hit a ship. */
function hazardBand(h: HazardSpec): { lo: number; hi: number } {
  const band = { lo: 0, hi: 0 };
  if (h.kind === 'belt') {
    band.lo = Math.min(...h.rocks.map((k) => k.r - k.radius));
    band.hi = Math.max(...h.rocks.map((k) => k.r + k.radius));
  } else if (h.kind === 'flare') {
    band.hi = Math.max(0, ...h.events.map((e) => e.range + 2 * e.thickness));
  } else if (h.kind === 'beam') {
    band.lo = h.innerRadius;
    band.hi = h.length;
  } else if (h.kind === 'jet') {
    band.lo = h.innerRadius;
    band.hi = h.length;
  } else {
    band.hi = h.maxRadius + h.thickness;
  }
  return band;
}

const betaOf = (p: Vec2): number => {
  const pp = p.x * p.x + p.y * p.y;
  return Math.sqrt(pp / (1 + pp));
};

/** Moves a ship with proper velocity `p` in a straight line for `dt` seconds. */
function drift(s: Vec2, p: Vec2, dt: number): void {
  const k = (C_SU * dt) / Math.sqrt(1 + p.x * p.x + p.y * p.y);
  s.x += k * p.x;
  s.y += k * p.y;
}

/** Keeps a proper velocity at `slowest` or more. */
function keepAbove(p: Vec2, slowest: number): void {
  const now = hypot(p.x, p.y);
  if (now === 0 || now >= slowest) return;
  p.x *= slowest / now;
  p.y *= slowest / now;
}

/** Distances from the field's body between which it acts on a ship. */
function fieldBand(f: FieldSpec): { lo: number; hi: number } {
  if (f.kind === 'drag') return { lo: f.inner, hi: f.outer };
  return { lo: 0, hi: f.kind === 'gravity' ? f.maxRadius : f.radius };
}

/**
 * Flies a lane with no input. True when the ship leaves the stage without touching a body, a beam, a
 * flare or a rock, and without overheating. Cooling is ignored, so the answer errs on the safe side. A
 * coarse stand-in for the Transit sim that is fast enough to run on every layout. Like the sim, it
 * never lets a field slow the ship below `minW`.
 */
export function laneIsClear(
  spec: SystemSpec,
  lane: number,
  w: number,
  minW: number = DEFAULT_BALANCE.run.minW,
): boolean {
  const { bodies, radius } = spec;
  const x0 = spec.entryLanes[lane]!.offset;
  const s: Vec2 = { x: x0, y: TABLES.stage.entryInset - Math.sqrt(radius * radius - x0 * x0) };
  const p: Vec2 = { x: 0, y: sinh(w) };
  const extents = bodies.map((b) => radialExtent(bodies, b.id));
  const bands = spec.hazards.map((h) => hazardBand(h));
  const fieldBands = spec.fields.map((f) => fieldBand(f));
  const slowest = sinh(minW);
  const shoved = new Set<number>();
  const at = still();
  let stride = TUNING.laneStep;
  let heat = 0;
  for (let t = 0; t < TUNING.maxLaneSeconds; ) {
    const beta = betaOf(p);
    const dt = stride / Math.max(C_SU * beta, TUNING.laneStep);
    // Half the move, the push at the midpoint, the other half: bent paths stay true at this step.
    drift(s, p, dt / 2);
    if (spec.fields.length > 0) {
      for (const f of spec.fields) applyField(spec, f, s, p, t + dt / 2, dt);
      keepAbove(p, slowest);
    }
    drift(s, p, dt / 2);
    t += dt;
    const d = hypot(s.x, s.y);
    if (d >= radius) return true;
    // `room` is how far the ship can fly before anything could touch it.
    let room = radius;
    for (const [i, f] of spec.fields.entries()) {
      bodyState(spec, f.body, t, at);
      const away = hypot(at.x - s.x, at.y - s.y);
      const outside = Math.max(fieldBands[i]!.lo - away, away - fieldBands[i]!.hi, 0);
      const moves = extents[f.body]!.hi > 0;
      const free = moves ? (outside * beta) / (beta + TUNING.bodyBeta) : outside;
      room = Math.min(room, Math.max(free, TUNING.fieldStep));
    }
    for (const b of bodies) {
      if (b.collide === 'none') continue;
      const reach = maxRadius(b) + SHIP_RADIUS_SU + TUNING.laneMargin;
      const e = extents[b.id]!;
      const outside = Math.max(e.lo - reach - d, d - e.hi - reach);
      const heatGap = b.heat ? outside - (b.heat.radius - b.radius) : outside;
      if (heatGap > 0) {
        room = Math.min(room, heatGap);
        continue;
      }
      bodyState(spec, b.id, t, at);
      const away = hypot(at.x - s.x, at.y - s.y);
      if (b.heat && away < b.heat.radius) {
        const depth = (b.heat.radius - away) / (b.heat.radius - at.radius);
        heat += b.heat.rate * Math.min(1, depth) * dt;
        room = 0;
      }
      const gap = away - reach;
      if (gap <= 0) return false;
      // Closing speed on whichever comes first, the heat zone or the surface.
      const free = b.heat ? Math.max(0, away - b.heat.radius) : gap;
      room = Math.min(room, (free * beta) / (beta + TUNING.bodyBeta));
    }
    for (const [i, h] of spec.hazards.entries()) {
      // Measured from the hazard's body, which may itself be on a wide orbit.
      bodyState(spec, h.body, t, at);
      const away = hypot(at.x - s.x, at.y - s.y);
      const outside =
        Math.max(bands[i]!.lo - away, away - bands[i]!.hi) - SHIP_RADIUS_SU - TUNING.laneMargin;
      const moves = extents[h.body]!.hi > 0;
      room = Math.min(room, moves ? (outside * beta) / (beta + TUNING.bodyBeta) : outside);
      if (outside > 0) continue;
      if (hazardHits(spec, h, s.x, s.y, t)) return false;
      heat += hazardHeat(spec, h, s.x, s.y, t) * dt;
      if (h.kind !== 'shell' || shoved.has(i) || away === 0) continue;
      const front = h.speed * (t - h.t0);
      if (front <= 0 || front >= h.maxRadius || Math.abs(away - front) > h.thickness / 2) continue;
      // Each front pushes once, as in the sim, and bends the rest of the path.
      shoved.add(i);
      p.x += (h.kick * (s.x - at.x)) / away;
      p.y += (h.kick * (s.y - at.y)) / away;
      keepAbove(p, slowest);
    }
    if (heat >= 1) return false;
    stride = Math.max(TUNING.laneStep, room);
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
  return spec.entryLanes.findIndex((_, lane) =>
    speeds.every((w) => laneIsClear(spec, lane, w, p.balance.run.minW)),
  );
}

/** The same range of rapidities as `entryRapidities`, packed closer together, slowest first. */
export function betweenRapidities(p: Pick<GenParams, 'balance' | 'node'>): number[] {
  const { crossing, secondsApart, samples } = TABLES.betweenW;
  const tested = entryRapidities(p);
  const longest = crossing / (C_SU * tanh(tested[0]!));
  const shortest = crossing / (C_SU * tanh(tested.at(-1)!));
  const count = Math.ceil(clamp((longest - shortest) / secondsApart, ...samples));
  return Array.from({ length: count }, (_, i) =>
    atanh(crossing / (C_SU * lerp(longest, shortest, i / (count - 1)))),
  );
}

/**
 * How many in-between speeds hit something on the default lane. A valid stage may have a few; the
 * generator prefers stages with none. Stops counting at `enough`.
 */
export function laneMisses(
  spec: SystemSpec,
  p: Pick<GenParams, 'balance' | 'node'>,
  enough: number,
): number {
  const lane = passThroughLane(spec, p);
  let misses = 0;
  for (const w of betweenRapidities(p)) {
    if (misses >= enough) break;
    if (!laneIsClear(spec, lane, w, p.balance.run.minW)) misses++;
  }
  return misses;
}

/** True when a ship that flies the lane without input at `w` passes through an anchor ring. */
export function laneHasSwing(spec: SystemSpec, lane: number, w: number): boolean {
  const x = spec.entryLanes[lane]!.offset;
  const half = Math.sqrt(spec.radius * spec.radius - x * x);
  const speed = C_SU * tanh(w);
  const at = still();
  for (let y = -half; y < half; y += TUNING.swingStep) {
    const d = hypot(x, y);
    for (const b of spec.bodies) {
      if (!b.anchor) continue;
      const { ringRadius } = b.anchor;
      const e = radialExtent(spec.bodies, b.id);
      if (d < e.lo - ringRadius || d > e.hi + ringRadius) continue;
      bodyState(spec, b.id, (y + half) / speed, at);
      if (hypot(at.x - x, at.y - y) < ringRadius) return true;
    }
  }
  return false;
}

/** Crosses the stage in the Transit sim without any input. False when a hit or a horizon ends the run. */
export function idleShipLives(
  spec: SystemSpec,
  lane: number,
  w: number,
  { balance }: Pick<GenParams, 'balance'>,
): boolean {
  const { ship, run } = balance;
  const s = transitSim.create(spec, { lane, w }, ship, { ...run.start }, balance);
  while (!s.outcome) transitSim.step(s, { anchor: false, steer: 0, boost: false });
  return s.outcome !== 'destroyed' && s.outcome !== 'swallowed';
}

/** True when no lane destroys an untouched ship at par. Only lanes that touch something are flown. */
export function everyLaneSurvivable(spec: SystemSpec, p: GenParams): boolean {
  const w = parEntryW(p);
  return spec.entryLanes.every(
    (_, lane) => laneIsClear(spec, lane, w, p.balance.run.minW) || idleShipLives(spec, lane, w, p),
  );
}

/** A fixed layout, turned by some angle until every lane is survivable. `make` gets that angle. */
export function turnUntilSurvivable(p: GenParams, make: (turn: number) => SystemSpec): SystemSpec {
  let spec = make(0);
  for (let i = 1; i < TUNING.turns && !everyLaneSurvivable(spec, p); i++) {
    spec = make(i * TUNING.turnStep);
  }
  return spec;
}

export interface CheckOptions extends OverlapOptions {
  /** The finale has no way through: it ends at the diner. */
  noPassThrough?: boolean;
  /** No lane may take an untouched ship at par from a full hull to nothing. Flies the real sim, so it is slow. */
  idleShipLives?: boolean;
  /** The home system is always entered through its scripted centre lane, not the default one. */
  scriptedLane?: boolean;
  /** More fuel than par is fine: the finale must be winnable with an empty tank from every lane. */
  extraFuel?: boolean;
}

export function checkSystem(spec: SystemSpec, p: GenParams, opts: CheckOptions = {}): string[] {
  const bad = [
    ...overlapProblems(spec, opts),
    ...pickupProblems(spec),
    ...lootProblems(spec, p, opts),
  ];
  if (bad.length === 0 && !opts.noPassThrough) {
    // The first safe lane is the default one: it must also offer something to do.
    const lane = passThroughLane(spec, p);
    if (lane < 0) bad.push('no entry lane is safe without input');
    else if (!opts.scriptedLane && !laneHasSwing(spec, lane, parEntryW(p)))
      bad.push('the default lane passes no body');
  }
  if (bad.length === 0 && opts.idleShipLives && !everyLaneSurvivable(spec, p)) {
    bad.push('a ship that does nothing is destroyed on one of the lanes');
  }
  return bad;
}

/**
 * The layout of last resort is a chain layout too: the first of a fixed row of seeds that keeps every
 * rule. `last` is only for conditions no layout of the kit fits.
 */
export function chainFallback(
  p: GenParams,
  checks: CheckOptions | undefined,
  generate: (rng: Rng, p: GenParams) => SystemSpec,
  last: () => SystemSpec,
): SystemSpec {
  for (let i = 0; i < TUNING.fallbackSeeds; i++) {
    const spec = generate(makeRng(derive(p.node.seed, 'fallback', i)), p);
    const pegs = spec.bodies.filter((b) => b.anchor).length;
    if (pegs < TABLES.chain.fewestBodies || validateSpec(spec).length > 0) continue;
    if (checkSystem(spec, p, checks).length === 0) return spec;
  }
  return last();
}
