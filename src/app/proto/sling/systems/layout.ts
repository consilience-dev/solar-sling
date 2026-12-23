/**
 * Lays a system of the prototype out from a plan in polar places: the star in the middle, a start body beside the
 * lane, an outer chain round one side, a faster inner chain near the star, and one body on the empty side that turns
 * a lost ship back. All bodies circle the star the same way, and each next ring lies ahead of the one before.
 */

import type { BodySpec, HazardSpec, OrbitSpec, Rng } from '@/contracts';
import { PI, sin, TAU } from '@/core';
import {
  addBody,
  createDraft,
  type Draft,
  finish,
  makeAsteroid,
  makePlanet,
  makeStar,
  planetName,
} from '@/gen/systems/kit';
import { addPickup, pickupArc } from '@/gen/systems/pickups';
import type { PlanetClass } from '@/gen/systems/tables';
import type { GenParams } from '@/gen/systems/types';
import type { SlingBody, SlingRole, SlingSystem } from './types';

const TUNING = {
  /** Speed of every body, su per second: enough to see which way it goes, little enough to aim at. */
  bodySpeed: 1.6,
  /** The line at its shortest, as a share of the ring. */
  shortest: 0.42,
  /** Half width of the gate, rad: about 40 degrees of rim in all. */
  gateHalfWidth: 0.35,
  /** What one pickup holds. */
  amount: { fuel: 3, boost: 1 },
  /** Distance between neighbours in an arc, su. */
  step: 11,
  /** An easy arc is passed early in the hold, as a share of the ring. A tight one lies just outside the shortest line. */
  easy: 0.72,
  tight: 1.12,
  /** Hull pips a hit costs. */
  damage: 1,
};

export interface Place {
  role: SlingRole;
  value: number;
  /** Distance from the star at time `at`, su. */
  r: number;
  /** Angle at time `at`, rad, for a system that turns counter-clockwise. The mirror image turns the other way. */
  angle: number;
  /** When a ship at an ordinary pace comes by, seconds of system time. */
  at: number;
  /** How far its motion leans in from the circle, rad. */
  lean: number;
  ring: number;
  look: { class: PlanetClass | 'asteroid'; radius: number };
  /** One arc of one kind around it. */
  arc?: { kind: 'fuel' | 'boost'; count: number; tight?: boolean };
}

export interface Plan {
  kind: SlingSystem['kind'];
  radius: number;
  star: { radius: number; tempK: number; heat: number };
  places: Place[];
  gate: { bearing: number; name: string };
  hurtsHull: boolean;
  dir: 1 | -1;
}

/** Name of the next stop and the parameters the shared kit wants. */
export interface PlanContext {
  seed: number;
  params: GenParams;
}

export interface Stage {
  d: Draft;
  star: BodySpec;
  /** In the order of the plan's places. */
  hosts: BodySpec[];
}

/**
 * A slightly oval orbit, met where it runs inward: there the motion leans off the circle by `lean`, which is what
 * points the bright window at the next ring instead of past it. At the end of the short axis the distance is the
 * semi-major axis and the sine of the lean is the eccentricity.
 */
function orbitOf({ r, angle, at, lean }: Place, dir: 1 | -1): OrbitSpec {
  const e = sin(lean);
  const period = (TAU * r) / TUNING.bodySpeed;
  const nearest = angle + PI / 2 + lean;
  return {
    a: r,
    e,
    argPeri: dir > 0 ? nearest : PI - nearest,
    meanAnomaly0: e - PI / 2 - (TAU * at) / period,
    period,
    dir,
  };
}

export function layStage(rng: Rng, plan: Plan, { params }: PlanContext): Stage {
  const { dir } = plan;
  const d = createDraft(rng, params, 'sunlike', { radius: plan.radius, dir });
  const sun = makeStar(rng, { name: d.name, ...plan.star, mass: 1 });
  const star = addBody(d, {
    ...sun,
    anchor: null,
    damage: TUNING.damage,
    heat: { radius: plan.star.heat, rate: sun.heat?.rate ?? 1 },
  });
  const stage: Stage = { d, star, hosts: [] };
  plan.places.forEach((place, i) => {
    const { look, ring, arc } = place;
    const name = planetName(d.name, i);
    const loose =
      look.class === 'asteroid'
        ? makeAsteroid(rng, name, look.radius)
        : makePlanet(rng, { name, class: look.class, radius: look.radius });
    const host = addBody(
      d,
      {
        ...loose,
        damage: TUNING.damage,
        scoop: null,
        anchor: { ringRadius: ring, minRadius: TUNING.shortest * ring },
      },
      -1,
      orbitOf(place, dir),
    );
    stage.hosts.push(host);
    if (!arc) return;
    const { minRadius } = host.anchor!;
    const r = arc.tight ? TUNING.tight * minRadius : TUNING.easy * ring;
    // On the side away from the star, clear of its heat.
    const middle = dir > 0 ? place.angle : PI - place.angle;
    const span = ((arc.count - 1) * TUNING.step) / r;
    for (const spot of pickupArc(host.id, r, middle - span / 2, span, arc.count))
      addPickup(d, arc.kind, TUNING.amount[arc.kind], spot);
  });
  return stage;
}

/** The ship comes in on the middle lane, straight at the star. */
export function finishStage(stage: Stage, plan: Plan, { seed }: PlanContext): SlingSystem {
  const { d, hosts } = stage;
  const bearing = plan.dir * plan.gate.bearing;
  const spec = { ...finish(d), exitBearings: [bearing] };
  return {
    kind: plan.kind,
    seed,
    spec,
    gate: { bearing, halfWidth: TUNING.gateHalfWidth, name: plan.gate.name },
    bodies: plan.places.map<SlingBody>(({ role, value }, i) => ({
      id: hosts[i]!.id,
      role,
      value,
    })),
    entryLane: 1,
    hurtsHull: plan.hurtsHull,
  };
}

/** A belt of rocks round the star, with gaps, that turns with the planets but faster. */
export function addRocks(
  stage: Stage,
  rng: Rng,
  o: { r: number; clumps: number; perClump: number; radius: number; spread: number; speed: number },
): void {
  const { d, star } = stage;
  const start = rng.range(0, TAU);
  const rocks = Array.from({ length: o.clumps * o.perClump }, (_, i) => ({
    r: o.r + rng.range(-o.spread, o.spread),
    angle0:
      start +
      (TAU * Math.floor(i / o.perClump)) / o.clumps +
      (((i % o.perClump) + rng.range(-0.2, 0.2)) * 3 * o.radius) / o.r,
    radius: o.radius * rng.range(0.8, 1.2),
  }));
  const belt: HazardSpec = {
    kind: 'belt',
    body: star.id,
    rRef: o.r,
    angVelRef: o.speed / o.r,
    dir: d.dir,
    damage: TUNING.damage,
    rocks,
  };
  d.hazards.push(belt);
}
