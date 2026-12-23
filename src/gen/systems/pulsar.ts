/**
 * A neutron star whose two beams sweep the inner system like the hand of a clock.
 *
 * The outer lanes run just outside the reach of the beams, so staying out is always safe and going in is
 * a choice. Beams, spin and planets all turn the same way: swinging in that sense gains speed and keeps
 * the ship in the gap between the beams, swinging against it loses speed and meets them head-on.
 * From the centre lane the gain is on the right (east) when the system turns counter-clockwise, and on
 * the left when it turns clockwise.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, PI, TAU } from '@/core';
import {
  addBody,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  makeCompact,
  makePlanet,
  parTime,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  between,
  corewardLine,
  laneOffset,
  meetInLane,
  movers,
  pieces,
  shiftToLane,
  spinCoupling,
  stock,
  topUp,
  twinBeams,
} from './kit-g5';
import { lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Wide enough that the outer lanes pass outside even the shortest beam. */
  radius: [590, 680] as const,
  mass: [1.2, 2] as const,
  planets: { counts: [1, 2, 3], weights: [1, 3, 3] },
  planetClasses: ['rocky', 'lava', 'desert', 'ice'] as const,
  /** Clear space between anchor rings at tier 0 and tier 1. */
  minGap: [14, 6] as const,
  spread: [0.95, 0.75] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.2,
  /** Rapidity from half a turn at the anchor minimum, in units of the par gain. */
  spinGain: 0.5,
  beam: {
    halfWidth: [0.1, 0.13] as const,
    innerRadius: 8,
    leastLength: 260,
    /** Space between the tip of a beam and the outer lanes. */
    laneGap: 5,
    /** Turning speed at tier 0 and tier 1, rad/s, with some spread. */
    angVel: [0.53, 0.78] as const,
    angVelSpread: 0.03,
    /** A beam has just swept the centre lane, by this angle, when a par ship comes within reach. */
    lead: [0.2, 0.7] as const,
    stunSeconds: 0.8,
  },
  magnetar: {
    regions: ['cmz', 'nuclearCluster'] as readonly string[],
    chance: 0.4,
    heatRadius: 16,
    halfWidth: [0.13, 0.16] as const,
    /** Magnetars turn slowly. The result stays above the slowest allowed beam. */
    slowdown: 0.75,
    leastAngVel: 0.5,
  },
  /** Exotic matter circles just outside the spin zone (20 su), in the path of the beams. */
  exotic: { r: [24, 30] as const, angVel: 0.15 },
  /** Snack pods move into the spin zone more often as the tier rises. */
  snack: { r: 15, angVel: 0.2, riskyChance: [0.15, 0.65] as const },
  fallback: {
    radius: 620,
    orbits: [105, 190] as const,
    angles: [2.4, -0.7] as const,
    radii: [2.6, 3.2] as const,
    classes: ['lava', 'ice'] as const,
    lead: 0.3,
    size: 0.5,
  },
};

function addPulsar(d: Draft, rng: Rng, size: number, lead: number, magnetar: boolean): BodySpec {
  const { p } = d;
  const m = TUNING.magnetar;
  const b = TUNING.beam;
  const halfWidth = between(magnetar ? m.halfWidth : b.halfWidth, size);
  const loose = makeCompact(rng, 'neutronStar', {
    name: d.name,
    mass: between(TUNING.mass, size),
    beamHalfAngle: halfWidth,
    magnetar,
  });
  const star = addBody(d, {
    ...loose,
    heat: magnetar ? { ...loose.heat!, radius: m.heatRadius } : loose.heat,
    spin: spinCoupling(p, {
      r: loose.anchor!.minRadius,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.neutronSpinZone,
      gain: TUNING.spinGain * p.dwPar,
      sense: d.dir,
    }),
  });
  const usual = between(b.angVel, d.tier) + lerp(-b.angVelSpread, b.angVelSpread, size);
  const angVel = magnetar ? Math.max(m.leastAngVel, usual * m.slowdown) : usual;
  const length = Math.max(b.leastLength, laneOffset(d) - b.laneGap);
  // The gate opens as a par ship arrives: a full gap between beams to use for the approach.
  const phase0 = -PI / 2 + d.dir * (lead + halfWidth - angVel * parTime(p, d.radius - length));
  d.hazards.push(
    twinBeams({
      body: star.id,
      halfWidth,
      innerRadius: b.innerRadius,
      length,
      angVel: d.dir * angVel,
      phase0,
      stunSeconds: b.stunSeconds,
    }),
  );
  return star;
}

/** What the planets have to offer once the spin has given its share. */
const planetTarget = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, gainTarget(p) - TUNING.spinGain * p.dwPar);

function addLoot(d: Draft, rng: Rng, star: BodySpec, risky: boolean): void {
  const { exotic, snack } = TUNING;
  const budget = lootBudget(d.p);
  stock(d, 'exotic', budget.exotic ?? 0, [
    {
      body: star.id,
      r: rng.range(...exotic.r),
      angle0: rng.range(0, TAU),
      angVel: d.dir * exotic.angVel,
    },
  ]);
  const count = pieces(budget, 'snacks');
  const close = Array.from({ length: count }, (_, i) => ({
    body: star.id,
    r: snack.r,
    angle0: (TAU * i) / count,
    angVel: d.dir * snack.angVel,
  }));
  const open = corewardLine(d, count, movers(rng, d)[0]);
  stock(d, 'snacks', budget.snacks ?? 0, risky ? close : open);
  topUp(rng, d);
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  const { tier, region } = p.node;
  const t = TUNING;
  const d = createDraft(rng, p, 'pulsar', { radius: rng.range(...t.radius) });
  const magnetar = t.magnetar.regions.includes(region) && rng.chance(t.magnetar.chance);
  const star = addPulsar(d, rng, rng.float(), rng.range(...t.beam.lead), magnetar);

  const count = t.planets.counts[rng.weighted(t.planets.weights)]!;
  const radii = Array.from({ length: count }, () => rng.range(...TABLES.planet.rockyRadius));
  const rings = radii.map((r) => anchorFor('planet', r).ringRadius);
  const room = {
    inner: star.anchor!.ringRadius,
    outer: d.radius - TABLES.stage.rimMargin,
    minGap: between(t.minGap, tier),
  };
  const spread = between(t.spread, tier);
  const orbits = placeOrbits(rng, { ...room, count, spread, rings });
  shiftToLane(d, orbits, rings, room);
  const planets = orbits.map((a, i) =>
    addBody(
      d,
      makePlanet(rng, {
        name: planetName(d.name, i),
        class: rng.pick(t.planetClasses),
        radius: radii[i]!,
      }),
      -1,
      circular(a, keplerBeta(t.beta1, orbits[0]!, a), rng.range(0, TAU), d.dir),
    ),
  );
  sizeToPar(d.bodies, planetTarget(p));
  meetInLane(d, planets);
  addLoot(d, rng, star, rng.chance(between(t.snack.riskyChance, tier)));
  return finish(d);
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'pulsar', { radius: f.radius, dir: 1 });
  const star = addPulsar(d, rng, f.size, f.lead, false);
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, planetTarget(p));
  addLoot(d, rng, star, false);
  return finish(d);
}

export const pulsar: ArchetypeDef = { id: 'pulsar', generate, fallback };
