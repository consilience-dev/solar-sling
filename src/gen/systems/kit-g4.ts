/** Building blocks shared by the giant, dwarf, disc and triple systems: pairs of stars, winds, drag and rubble. */
import type { Rng } from '@/contracts/core-api';
import type { ResourceKind } from '@/contracts/run';
import type { BeltRock, BodySpec, HazardSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { sinh, TAU } from '@/core';
import { entryRapidities, laneIsClear } from './checks';
import {
  addBody,
  aimAtLane,
  aimFirstSwings,
  anchorFor,
  circular,
  type Draft,
  finish,
  isGiant,
  makePlanet,
  parEntryW,
  periodFor,
} from './kit';
import { addPickup, type Loot, pickupArc } from './pickups';
import { orbitBeta } from './rails';
import { type PlanetClass, type Range, TABLES } from './tables';
import type { GenParams } from './types';

/** Phases tried until the port lane is safe at every entry speed. */
export const AIM_TRIES = 10;

const TUNING = {
  safeOffset: { clearance: 3, reach: 0.65 },
  /** Pickups beside a planet: distance from its orbit as a share of its ring, count, and spacing in su. */
  trail: { offset: 0.6, spots: 3, step: 11 },
};

/** One planet of a layout. Distances in su, angles in rad from +x at t = 0. */
export interface PlanetPlan {
  class: PlanetClass;
  radius: number;
  a: number;
  angle: number;
}

export const planetRing = (radius: number): number => anchorFor('planet', radius).ringRadius;

export const rollPlanetRadius = (rng: Rng, cls: PlanetClass): number =>
  rng.range(...(isGiant(cls) ? TABLES.planet.giantRadius : TABLES.planet.rockyRadius));

export function addPlanet(
  d: Draft,
  rng: Rng,
  plan: PlanetPlan,
  name: string,
  beta: number,
  parent = -1,
): BodySpec {
  return addBody(
    d,
    makePlanet(rng, { name, class: plan.class, radius: plan.radius }),
    parent,
    circular(plan.a, beta, plan.angle, d.dir),
  );
}

/** Slows a pair, both alike, until neither star moves faster than `maxBeta`. Call it after sizeToPar. */
export function limitPair(pair: readonly BodySpec[], maxBeta: number): void {
  const orbits = pair.map((b) => b.orbit!);
  const period = Math.max(...orbits.map((o) => Math.max(o.period, periodFor(o.a, maxBeta))));
  for (const o of orbits) o.period = period;
}

/** True when bodies alone never block the port lane. Leaving fields and hazards out makes it quick. */
export function portIsClear(d: Draft): boolean {
  const bare = { ...finish(d), fields: [], hazards: [] };
  return entryRapidities(d.p).every((w) => laneIsClear(bare, 0, w));
}

/**
 * How far outside a planet's orbit a lane may run so that ships in it always clear the planet, at any
 * speed, and still pass through its anchor ring.
 */
export const safeOffset = (rng: Rng, radius: number): number =>
  rng.range(radius + TUNING.safeOffset.clearance, TUNING.safeOffset.reach * planetRing(radius));

/**
 * Lines up first swings, and makes sure that ships faster or slower than par miss the planet in the
 * port lane, the one a ship without a choice is sent down. When only one planet reaches the outer
 * lanes, it goes there.
 */
export function aimLanes(d: Draft, rng: Rng): void {
  const lane = TABLES.stage.laneOffset * d.radius;
  const inReach = d.bodies.filter(
    (b) =>
      b.kind === 'planet' && b.orbit!.a > lane - TUNING.safeOffset.reach * b.anchor!.ringRadius,
  );
  for (let i = 0; i < AIM_TRIES; i++) {
    aimFirstSwings(d, rng);
    if (inReach.length === 1) aimAtLane(d, rng, inReach[0]!, -lane, i % 2 === 0 ? 1 : -1);
    if (portIsClear(d)) return;
  }
}

/* ---------- fields ---------- */

/**
 * Wind strength that costs a ship at par `dw` of rapidity on its way straight in from `outer`, where
 * the wind ends, to `inner`. Flying out gives the same amount back.
 */
export function windStrength(p: GenParams, dw: number, inner: number, outer: number): number {
  const width = outer - inner;
  const push = (width * width) / (2 * outer);
  return (dw * C_SU * sinh(parEntryW(p))) / push;
}

/** Drag that costs `dw` of rapidity over `length` su of flight. The loss does not depend on speed. */
export const dragFor = (dw: number, length: number): number => (dw * C_SU) / length;

/* ---------- rubble ---------- */

/** `count` rocks spread around a ring of radius r, unevenly enough to leave openings. */
export function rockRing(
  rng: Rng,
  o: { r: number; halfWidth: number; count: number; radius: Range; jitter: number },
): BeltRock[] {
  const first = rng.range(0, TAU);
  const step = TAU / o.count;
  return Array.from({ length: o.count }, (_, i) => ({
    r: o.r + rng.range(-o.halfWidth, o.halfWidth),
    angle0: first + step * (i + rng.range(-o.jitter, o.jitter)),
    radius: rng.range(...o.radius),
  }));
}

/** Rocks around `body` that move at `beta` at distance `rRef`, the same way round as everything else. */
export function addBelt(
  d: Draft,
  body: BodySpec,
  rRef: number,
  beta: number,
  rocks: BeltRock[],
): void {
  const belt: HazardSpec = {
    kind: 'belt',
    body: body.id,
    rRef,
    angVelRef: TAU / periodFor(rRef, beta),
    dir: d.dir,
    damage: 1,
    rocks,
  };
  d.hazards.push(belt);
}

/** Kepler speed at `r`, read off a body that already orbits the same centre. */
export const betaAt = (r: number, guide: BodySpec): number =>
  orbitBeta(guide.orbit!) * Math.sqrt(guide.orbit!.a / r);

/* ---------- pickups ---------- */

/**
 * Spreads `total` of a resource over short trails that travel with the given planets, just outside
 * their orbits. That is where a ship comes out of a swing that goes with the traffic.
 */
export function swingLoot(
  d: Draft,
  hosts: readonly BodySpec[],
  kind: ResourceKind,
  total: number,
  share: number = TUNING.trail.offset,
): void {
  const { spots, step } = TUNING.trail;
  for (const host of hosts) {
    const orbit = host.orbit!;
    const r = orbit.a + share * host.anchor!.ringRadius;
    const at = orbit.dir * orbit.meanAnomaly0;
    const span = (orbit.dir * step * (spots - 1)) / r;
    const spin = (orbit.dir * TAU) / orbit.period;
    for (const spot of pickupArc(host.parent, r, at - span / 2, span, spots, spin)) {
      addPickup(d, kind, total / (hosts.length * spots), spot);
    }
  }
}

/** Amount of `kind` par asks for, 0 when the map does not offer it. */
export const parLoot = (budget: Loot, kind: ResourceKind): number => budget[kind] ?? 0;
