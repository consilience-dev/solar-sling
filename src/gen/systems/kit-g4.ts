/** Building blocks shared by the giant, dwarf, disc and triple systems: pairs of stars, winds, drag and rubble. */
import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import type { BeltRock, BodySpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { derive, makeRng, sinh, TAU, tanh } from '@/core';
import { type ChainOptions, type Chains, chainGain } from './chains';
import {
  type CheckOptions,
  chainFallback,
  entryRapidities,
  laneIsClear,
  turnUntilSurvivable,
} from './checks';
import {
  addBody,
  aimAtLane,
  aimFirstSwings,
  circular,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  makePlanet,
  parEntryW,
  periodFor,
  planetName,
  sizeToPar,
} from './kit';
import { addPickup, type HarvestArc, type Loot, pickupArc, sprinklePickups } from './pickups';
import { orbitBeta } from './rails';
import { type PlanetClass, type Range, TABLES } from './tables';
import type { ArchetypeDef, GenParams } from './types';

/** Phases tried until the port lane is safe at every entry speed. */
const AIM_TRIES = 10;

const TUNING = {
  /** A fallback planet whose ring reaches the outer lanes with this share of itself gets timed to one. */
  laneReach: 0.65,
  /**
   * Bodies with harvest arcs. More on the outside than usual: large stars push the chains far out, and
   * a ship that dares little should still find something to sweep at most of its swings.
   */
  hosts: { inner: 3, outer: 5, outerWorth: 0.6 },
  /** Rounds of drawing a new layout when the chains find no room. */
  layouts: 8,
};

/** One planet of a layout. Distances in su, angles in rad from +x at t = 0. */
export interface PlanetPlan {
  class: PlanetClass;
  radius: number;
  a: number;
  angle: number;
}

function addPlanet(d: Draft, rng: Rng, plan: PlanetPlan, name: string, beta: number): BodySpec {
  return addBody(
    d,
    makePlanet(rng, { name, class: plan.class, radius: plan.radius }),
    -1,
    circular(plan.a, beta, plan.angle, d.dir),
  );
}

/** True when bodies alone never block the port lane. Leaving fields and hazards out makes it quick. */
function portIsClear(d: Draft): boolean {
  const bare = { ...finish(d), fields: [], hazards: [] };
  return entryRapidities(d.p).every((w) => laneIsClear(bare, 0, w, d.p.balance.run.minW));
}

/**
 * Lines up first swings, and makes sure that ships faster or slower than par miss the planet in the
 * port lane, the one a ship without a choice is sent down. When only one planet reaches the outer
 * lanes, it goes there.
 */
function aimLanes(d: Draft, rng: Rng): void {
  const lane = TABLES.stage.laneOffset * d.radius;
  const inReach = d.bodies.filter(
    (b) => b.kind === 'planet' && b.orbit!.a > lane - TUNING.laneReach * b.anchor!.ringRadius,
  );
  for (let i = 0; i < AIM_TRIES; i++) {
    aimFirstSwings(d, rng);
    if (inReach.length === 1) aimAtLane(d, rng, inReach[0]!, -lane, i % 2 === 0 ? 1 : -1);
    if (portIsClear(d)) return;
  }
}

/* ---------- chains ---------- */

/** The rapidity a stage is expected to give, the unit in which chains count their gain. */
export const parGain = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, p.dwPar * p.node.boostFactor);

/** Fixed planets for a fallback, sized and timed as one set. */
export function fixedPlanets(
  d: Draft,
  rng: Rng,
  plans: readonly PlanetPlan[],
  beta1: number,
  extraGain = 0,
): void {
  plans.forEach((plan, i) => {
    addPlanet(d, rng, plan, planetName(d.name, i), keplerBeta(beta1, plans[0]!.a, plan.a));
  });
  sizeToPar(d.bodies, gainTarget(d.p) + extraGain);
  aimLanes(d, rng);
}

/** Speed between two stars at which the quicker one carries `share` of par, up to `maxBeta`. */
export function pairSpeed(p: GenParams, share: number, massRatio: number, maxBeta: number): number {
  const larger = Math.max(massRatio, 1) / (1 + massRatio);
  return Math.min(maxBeta, tanh(share * parGain(p))) / larger;
}

/** What is left for the chains when the stars in the middle give speed too, in units of par. */
export const gainBeside = (p: GenParams, stars: readonly BodySpec[]): number =>
  TABLES.chain.gain - chainGain(stars) / parGain(p);

/** Chain lengths beside a pair of stars, which are links themselves. Fourteen bodies are the most. */
export const BESIDE_PAIR = { outer: [4, 4], inner: [3, 5] } satisfies Partial<ChainOptions>;

/** Draws layouts until one has room for its chains. */
export function firstWithRoom(draw: () => SystemSpec | null): SystemSpec | null {
  for (let i = 0; i < TUNING.layouts; i++) {
    const spec = draw();
    if (spec) return spec;
  }
  return null;
}

/** No lane of these stages takes a ship that does nothing from a full hull to none. */
const CHECKS: CheckOptions = { idleShipLives: true };

/**
 * An archetype that draws layouts until one has room for its chains. Its fallback is a chain layout as
 * well. The fixed layout, which `build` always has room for, is only for conditions no other fits.
 */
export function chainArchetype<L>(
  id: ArchetypeId,
  roll: (rng: Rng, p: GenParams) => L,
  build: (rng: Rng, p: GenParams, layout: L) => SystemSpec | null,
  fixed: L,
): ArchetypeDef {
  const last = (p: GenParams): SystemSpec =>
    turnUntilSurvivable(p, (turn) => build(makeRng(derive(p.node.seed, 'last', turn)), p, fixed)!);
  const generate = (rng: Rng, p: GenParams): SystemSpec => {
    for (let i = 0; i < TUNING.layouts; i++) {
      const spec = build(rng, p, roll(rng, p));
      if (spec) return spec;
    }
    return last(p);
  };
  return {
    id,
    checks: CHECKS,
    generate,
    fallback: (p) => chainFallback(p, CHECKS, generate, () => last(p)),
  };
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

/** An arc placed by hand, for places where `harvestArcs` would not put one. It runs the way bodies orbit. */
export function handArc(
  d: Draft,
  host: BodySpec,
  o: { r: number; weight: number; from: number; span: number; count: number; angVel?: number },
): HarvestArc {
  const angVel = o.angVel ? d.dir * o.angVel : 0;
  const spots = pickupArc(host.id, o.r, o.from, d.dir * o.span, o.count, angVel);
  const angle0 = o.from + (d.dir * o.span * o.count) / (o.count - 1);
  return {
    host,
    r: o.r,
    weight: o.weight,
    spots,
    beyond: { body: host.id, r: o.r, angle0, angVel },
  };
}

export interface LitArcs {
  /** Distances in stellar radii, inner first, and the worth of each arc. */
  at: readonly [number, number];
  weight: readonly [number, number];
  pieces: number;
  /** Longest sweep, and the turn between the two arcs, rad. */
  span: number;
  turn: number;
  /** Heat a ship at par picks up on the whole inner arc. At 1 the hull burns. */
  dare: number;
}

/**
 * Two arcs in the light of a star that spiral in: a ship meets the outer one first. The hotter the
 * star, the shorter they are, so that the inner one can always be swept in one daring go.
 */
export function litArcs(
  d: Draft,
  rng: Rng,
  p: GenParams,
  star: BodySpec,
  o: LitArcs,
): { inner: HarvestArc; outer: HarvestArc } {
  const heat = star.heat!;
  const r = o.at[0] * star.radius;
  const perSecond = (heat.rate * (heat.radius - r)) / (heat.radius - star.radius);
  const longest = (o.dare * C_SU * tanh(parEntryW(p))) / perSecond;
  // The snack pod after the last pickup is part of the sweep.
  const span = (Math.min(o.span, longest / r) * (o.pieces - 1)) / o.pieces;
  const first = rng.range(0, TAU);
  const arc = (i: 0 | 1, from: number) =>
    handArc(d, star, {
      r: o.at[i] * star.radius,
      weight: o.weight[i],
      from,
      span,
      count: o.pieces,
    });
  return { inner: arc(0, first + d.dir * (span + o.turn)), outer: arc(1, first) };
}

/**
 * Fills the stage up to `budget`: along the chains, or around the fixed planets of a fallback. The
 * bodies in `done` get nothing, because the archetype has filled them already.
 */
export function spreadLoot(
  rng: Rng,
  d: Draft,
  chains: Chains | null,
  budget: Loot,
  done: readonly BodySpec[],
): void {
  if (chains) {
    const { inner, outer, outerWorth } = TUNING.hosts;
    const depth = (b: BodySpec) => b.orbit!.a;
    const deep = [...chains.inner].sort((a, b) => depth(a) - depth(b)).slice(0, inner);
    const wide = rng.shuffle([...chains.gates, ...chains.outer]).slice(0, outer);
    sprinklePickups(rng, d, budget, {
      hosts: [
        ...deep.map((body) => ({ body, worth: 1 })),
        ...wide.map((body) => ({ body, worth: outerWorth })),
      ],
      paths: chains.paths,
    });
  } else {
    const least = Object.fromEntries(done.map((b) => [b.id, Number.POSITIVE_INFINITY]));
    sprinklePickups(rng, d, budget, { least });
  }
}

/** One whole snack pod, which repairs one hull pip. The rest of the budget goes along the chains. */
export function riskyPod(d: Draft, budget: Loot, spot: HarvestArc['beyond']): void {
  if (parLoot(budget, 'snacks') >= 1) addPickup(d, 'snacks', 1, spot);
}

/** Amount of `kind` par asks for, 0 when the map does not offer it. */
export const parLoot = (budget: Loot, kind: ResourceKind): number => budget[kind] ?? 0;
