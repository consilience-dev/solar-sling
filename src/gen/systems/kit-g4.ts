/** Building blocks shared by the giant, dwarf, disc and triple systems: pairs of stars, winds, drag and rubble. */
import type { Rng } from '@/contracts/core-api';
import type { ResourceKind } from '@/contracts/run';
import type { BeltRock, BodySpec, HazardSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { PI, sinh, TAU } from '@/core';
import {
  addBody,
  anchorFor,
  circular,
  type Draft,
  type LooseBody,
  makePlanet,
  parEntryW,
  periodFor,
} from './kit';
import { addPickup, type Loot, pickupArc } from './pickups';
import { orbitBeta } from './rails';
import { type PlanetClass, type Range, TABLES } from './tables';
import type { GenParams } from './types';

const TUNING = {
  /** Swing arcs: distance from the planet as a share of its ring, length in rad, spots per arc. */
  arc: { radius: 0.6, span: 1.7, spots: 3 },
};

/** One planet of a layout. Distances in su, angles in rad from +x at t = 0. */
export interface PlanetPlan {
  class: PlanetClass;
  radius: number;
  a: number;
  angle: number;
}

export const isBig = (cls: PlanetClass): boolean => cls === 'gasGiant' || cls === 'iceGiant';

export const planetRing = (cls: PlanetClass, radius: number): number =>
  anchorFor(isBig(cls) ? 'giantPlanet' : 'planet', radius).ringRadius;

export const rollPlanetRadius = (rng: Rng, cls: PlanetClass): number =>
  rng.range(...(isBig(cls) ? TABLES.planet.giantRadius : TABLES.planet.rockyRadius));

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

/* ---------- pairs ---------- */

export interface PairOpts {
  separation: number;
  /** Mass of the first body as a share of the pair's mass. The lighter body swings wider and faster. */
  massShare: number;
  /** Speed of the two relative to each other. sizeToPar rescales it. */
  beta: number;
  /** Direction of the first body from the barycentre at t = 0. */
  angle: number;
  /** Body the barycentre travels with, or -1 for the system origin. */
  parent?: number;
}

/** Two bodies on opposite sides of their barycentre, always exactly `separation` apart. */
export function addPair(
  d: Draft,
  first: LooseBody,
  second: LooseBody,
  o: PairOpts,
): [BodySpec, BodySpec] {
  const place = (body: LooseBody, share: number, angle: number) =>
    addBody(d, body, o.parent ?? -1, circular(share * o.separation, share * o.beta, angle, d.dir));
  return [place(first, 1 - o.massShare, o.angle), place(second, o.massShare, o.angle + PI)];
}

/**
 * Gives both bodies the period of the slower one, and slows them further if either would pass
 * `maxBeta`. Call it after sizeToPar, whose speed limit can slow one of the two alone and so break
 * the pair apart.
 */
export function lockPair(a: BodySpec, b: BodySpec, maxBeta: number = TABLES.speed.maxBeta): void {
  const orbits = [a.orbit!, b.orbit!];
  const period = Math.max(...orbits.map((o) => Math.max(o.period, periodFor(o.a, maxBeta))));
  for (const o of orbits) o.period = period;
}

/* ---------- fields ---------- */

/**
 * Wind strength that costs a ship at par `dw` of rapidity on its way straight in from `outer`, where
 * the wind ends, to `inner`. Flying out gives the same amount back.
 */
export function windStrength(p: GenParams, dw: number, inner: number, outer: number): number {
  const push = (outer - inner) ** 2 / (2 * outer);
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
 * Spreads `total` of a resource over arcs that travel with the given bodies. Each arc ends where a
 * ship swinging with the traffic should let go to fly coreward.
 */
export function swingLoot(
  d: Draft,
  hosts: readonly BodySpec[],
  kind: ResourceKind,
  total: number,
  share: number = TUNING.arc.radius,
): void {
  const { span, spots } = TUNING.arc;
  const letGo = d.dir > 0 ? 0 : PI;
  for (const host of hosts) {
    const r = share * host.anchor!.ringRadius;
    for (const spot of pickupArc(host.id, r, letGo - d.dir * span, d.dir * span, spots)) {
      addPickup(d, kind, total / (hosts.length * spots), spot);
    }
  }
}

/** Amount of `kind` par asks for, 0 when the map does not offer it. */
export const parLoot = (budget: Loot, kind: ResourceKind): number => budget[kind] ?? 0;
