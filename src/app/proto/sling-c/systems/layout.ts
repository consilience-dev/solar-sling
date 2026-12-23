/**
 * Lays a system of the prototype out from a plan in polar places: the star in the middle, a start body at the bottom,
 * a safe outer chain round one side and a faster inner chain close round the other. Each chain runs its own way
 * round, so that both climb to the gate, and each next ring lies ahead of the one before.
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
import type { BodyExtra, ProtoSystem } from '../types';

const TUNING = {
  /** Speed of every body, su per second: enough to see which way it goes, little enough to aim at. */
  bodySpeed: 1,
  /** Period of a star that stands beside the middle, s. */
  standing: 1e6,
  /** The line at its shortest, as a share of the ring. */
  shortest: 0.42,
  /** Distance between neighbours in an arc, su. */
  step: 11,
  /** An easy arc is passed early in the hold, as a share of the ring. A tight one lies just outside the shortest line. */
  easy: 0.72,
  tight: 1.12,
  /** Hull pips a hit costs. */
  damage: 1,
};

export interface Place {
  role: NonNullable<BodyExtra['role']>;
  value: number;
  /** Distance from the star at time `at`, su. */
  r: number;
  /** Angle at time `at`, rad, before the system is mirrored. */
  angle: number;
  /** When a ship at an ordinary pace comes by, seconds of system time. */
  at: number;
  /** Which way round it goes: 1 counter-clockwise, -1 clockwise. */
  turns: 1 | -1;
  /** How far its motion leans off the circle, rad: toward the star when positive, away from it when negative. */
  lean: number;
  ring: number;
  look: { class: PlanetClass | 'asteroid'; radius: number };
  /** One arc of one kind around it. */
  arc?: { kind: 'fuel' | 'boost'; count: number; tight?: boolean; amount?: number };
}

export interface Plan {
  radius: number;
  star: {
    radius: number;
    tempK: number;
    heat: number;
    /** Where it stands when not in the middle: distance from there, su, and angle, rad, before mirroring. */
    off?: { r: number; angle: number };
  };
  places: Place[];
  gate: { bearing: number; name: string; half: number };
  /** A hit costs speed, never hull. */
  safe: boolean;
  /** -1 swaps left and right. */
  dir: 1 | -1;
  /** One good way through, as places of the plan. */
  route?: number[];
}

export interface Stage {
  d: Draft;
  star: BodySpec;
  /** In the order of the plan's places. */
  hosts: BodySpec[];
}

/**
 * A slightly oval orbit, met at the end of its short axis, where the distance is the semi-major axis and the motion
 * leans off the circle by an angle whose sine is the eccentricity: inward on the way to the star, outward after it.
 * That lean is what points the bright window at the next ring instead of past it.
 */
function orbitOf({ r, angle, at, lean, turns }: Place, mirror: 1 | -1): OrbitSpec {
  const e = Math.abs(sin(lean));
  const period = (TAU * r) / TUNING.bodySpeed;
  const side = lean < 0 ? 1 : -1;
  // From the point nearest the star to the end of the short axis, along the motion.
  const nearest = angle - turns * side * (PI / 2 + Math.abs(lean));
  return {
    a: r,
    e,
    argPeri: mirror > 0 ? nearest : PI - nearest,
    meanAnomaly0: side * (PI / 2 - e) - (TAU * at) / period,
    period,
    dir: mirror * turns > 0 ? 1 : -1,
  };
}

/** Holds the star beside the middle. It takes days to get anywhere. */
const standing = ({ r, angle }: { r: number; angle: number }, mirror: 1 | -1): OrbitSpec => ({
  a: r,
  e: 0,
  argPeri: mirror > 0 ? angle : PI - angle,
  meanAnomaly0: 0,
  period: TUNING.standing,
  dir: 1,
});

export function layStage(rng: Rng, plan: Plan, params: GenParams): Stage {
  const { dir } = plan;
  const d = createDraft(rng, params, 'sunlike', { radius: plan.radius, dir });
  const { off, heat, ...looks } = plan.star;
  const sun = makeStar(rng, { name: d.name, ...looks, mass: 1 });
  const star = addBody(
    d,
    {
      ...sun,
      anchor: null,
      damage: TUNING.damage,
      heat: { radius: heat, rate: sun.heat?.rate ?? 1 },
    },
    -1,
    off ? standing(off, dir) : null,
  );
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
      off ? star.id : -1,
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
      addPickup(d, arc.kind, arc.amount ?? 1, spot);
  });
  return stage;
}

/** What a MAX release at every world of the better way adds up to. */
function bestWay(places: readonly Place[]): number {
  const sum = (role: Place['role']) =>
    places.reduce((total, p) => total + (p.role === role ? p.value : 0), 0);
  return sum('start') + Math.max(sum('outer'), sum('inner'));
}

/** The ship comes in at the bottom, flying straight at the star. */
export function finishStage({ d }: Stage, plan: Plan): ProtoSystem {
  const bearing = plan.dir * plan.gate.bearing;
  const spec = { ...finish(d), exitBearings: [bearing] };
  return {
    spec,
    name: spec.name,
    entry: { offset: 0, bearing: 0 },
    gate: { bearing, half: plan.gate.half, name: plan.gate.name },
    // The star comes first in the kit and has nothing to hold on to.
    bodies: [null, ...plan.places.map(({ role, value }) => ({ role, value }))],
    // Body 0 is the star.
    ...(plan.route && { route: plan.route.map((place) => place + 1) }),
    best: bestWay(plan.places),
    safe: plan.safe,
  };
}

/** A place seen from the middle, the star or a world: su and rad, before mirroring. */
export interface Polar {
  r: number;
  angle: number;
}

/** Rocks round the star, all on their way together, or round world `about`. At speed 0 they keep their place there. */
export function addRocks(
  stage: Stage,
  rng: Rng,
  o: { about?: number; places: Polar[]; radius: number; speed: number; turns: 1 | -1 },
): void {
  const { d, star, hosts } = stage;
  const rRef = o.places[0]!.r;
  const belt: HazardSpec = {
    kind: 'belt',
    body: (o.about === undefined ? star : hosts[o.about]!).id,
    rRef,
    angVelRef: o.speed / rRef,
    dir: d.dir * o.turns > 0 ? 1 : -1,
    damage: TUNING.damage,
    rocks: o.places.map(({ r, angle }) => ({
      r,
      angle0: d.dir > 0 ? angle : PI - angle,
      radius: o.radius * rng.range(0.8, 1.2),
    })),
  };
  d.hazards.push(belt);
}
