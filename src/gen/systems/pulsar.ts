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
import type { BodySpec, HazardSpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, hypot, lerp, makeRng, PI, TAU, wrapPi } from '@/core';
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
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  between,
  circleAngle,
  corewardLine,
  laneOffset,
  meetInLanes,
  meetingTime,
  movers,
  parBeta,
  pickDir,
  pieces,
  shiftToLane,
  spinCoupling,
  stock,
  topUp,
  twinBeams,
  withOpenPort,
} from './kit-g5';
import { lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Wide enough that the outer lanes pass outside even the shortest beam. */
  radius: [590, 625] as const,
  mass: [1.2, 2] as const,
  planets: { counts: [1, 2, 3], weights: [3, 3, 1] },
  /** Planets stay within this multiple of the outer lanes' offset, where ships pass. */
  planetReach: 1.3,
  /** The planet that serves the outer lanes orbits this far outside them, in anchor rings: clear of the beams. */
  laneReach: [-0.6, -0.3] as const,
  planetClasses: ['rocky', 'lava', 'desert', 'ice'] as const,
  /** Clear space between anchor rings at tier 0 and tier 1. */
  minGap: [14, 6] as const,
  spread: [0.95, 0.75] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.2,
  /** Rapidity from half a turn at the anchor minimum, in units of the par gain. */
  spinGain: 0.5,
  headroom: 1.8,
  beam: {
    halfWidth: [0.1, 0.12] as const,
    innerRadius: 8,
    leastLength: 260,
    /** Space between the tip of a beam and the outer lanes. */
    laneGap: 5,
    /** Turning speed at tier 0 and tier 1, rad/s, with some spread. */
    angVel: [0.51, 0.62] as const,
    angVelSpread: 0.01,
    /** A beam passes the first planet this long after a par ship gets there, s: time for one swing. */
    delay: [-0.7, -0.1] as const,
    tries: 8,
    /** Time step when counting hits, s. */
    hitStep: 0.05,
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
    orbits: [105, 268] as const,
    angles: [2.4, -0.7] as const,
    radii: [2.6, 3.2] as const,
    classes: ['lava', 'ice'] as const,
    delay: -0.4,
    size: 0.5,
  },
};

function addPulsar(d: Draft, rng: Rng, size: number, magnetar: boolean): BodySpec {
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
  d.hazards.push(
    twinBeams({
      body: star.id,
      halfWidth,
      innerRadius: b.innerRadius,
      length: Math.max(b.leastLength, laneOffset(d) - b.laneGap),
      angVel: d.dir * angVel,
      phase0: 0,
      stunSeconds: b.stunSeconds,
    }),
  );
  return star;
}

/**
 * Times the beams for the line this stage is built around: meet the first planet head-on, fly in behind
 * the beam that has just gone by, swing the pulsar with its spin and leave coreward in the same gap.
 */
function openGate(d: Draft, first: BodySpec, delay: number): void {
  const lane = d.dir > 0 ? -1 : 1;
  const t = meetingTime(d, first, lane);
  const angle = circleAngle(first.orbit!, t);
  for (const h of d.hazards) {
    if (h.kind === 'beam') h.phase0 = wrapPi(angle - h.angVel * (t + delay));
  }
}

type Beam = Extract<HazardSpec, { kind: 'beam' }>;

/**
 * How often the beams hit a par ship that flies up the centre lane, takes a quarter turn round the pulsar
 * at the edge of its ring and flies on: the most natural first try.
 */
function centreHits(d: Draft): number {
  const beam = d.hazards.find((h): h is Beam => h.kind === 'beam')!;
  const ring = d.bodies[beam.body]!.anchor!.ringRadius;
  const inbound = d.radius - ring;
  const arc = (PI / 2) * ring;
  const step = TUNING.beam.hitStep;
  let hits = 0;
  let safeUntil = 0;
  for (let t = 0; ; t += step) {
    const flown = t * C_SU * parBeta(d.p);
    const past = flown - inbound - arc;
    const turn = clamp(flown - inbound, 0, arc) / ring;
    const r = Math.max(ring, inbound + ring - flown, hypot(ring, Math.max(0, past)));
    if (past > 0 && r > beam.length) return hits;
    const angle = past > 0 ? atan2(past, ring) : turn - PI / 2;
    const off = 2 * (angle - beam.phase0 - beam.angVel * t);
    if (t < safeUntil || r > beam.length) continue;
    if (Math.abs(wrapPi(off)) > 2 * (beam.halfWidth + SHIP_RADIUS_SU / r)) continue;
    hits++;
    safeUntil = t + d.p.balance.transit.invulnSeconds;
  }
}

/** The beams put most lines out of reach at any moment, so each planet has to be worth the trip. */
const planetTarget = (p: GenParams): number => TUNING.headroom * gainTarget(p);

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

function layOut(rng: Rng, p: GenParams): SystemSpec {
  const { tier, region } = p.node;
  const t = TUNING;
  const count = t.planets.counts[rng.weighted(t.planets.weights)]!;
  const d = createDraft(rng, p, 'pulsar', {
    radius: rng.range(...t.radius),
    // A single planet serves the default lane, where it has to come toward the ship.
    dir: count > 1 ? pickDir(rng) : 1,
  });
  const magnetar = t.magnetar.regions.includes(region) && rng.chance(t.magnetar.chance);
  const star = addPulsar(d, rng, rng.float(), magnetar);

  const radii = Array.from({ length: count }, () => rng.range(...TABLES.planet.rockyRadius));
  const rings = radii.map((r) => anchorFor('planet', r).ringRadius);
  const room = {
    inner: star.anchor!.ringRadius,
    outer: t.planetReach * laneOffset(d),
    minGap: between(t.minGap, tier),
  };
  const spread = between(t.spread, tier);
  const orbits = placeOrbits(rng, { ...room, count, spread, rings });
  shiftToLane(d, orbits, rings, { ...room, reach: t.laneReach });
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
  const first = meetInLanes(d, rng, planets);
  if (first) {
    // Of a few timings, keep the one that is kindest to a beginner in the centre lane.
    const delays = Array.from({ length: t.beam.tries }, () => rng.range(...t.beam.delay));
    const hits = delays.map((delay) => {
      openGate(d, first, delay);
      return centreHits(d);
    });
    openGate(d, first, delays[hits.indexOf(Math.min(...hits))]!);
  }
  addLoot(d, rng, star, rng.chance(between(t.snack.riskyChance, tier)));
  return finish(d);
}

const generate = (rng: Rng, p: GenParams): SystemSpec => withOpenPort(rng, p, (r) => layOut(r, p));

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'pulsar', { radius: f.radius, dir: 1 });
  const star = addPulsar(d, rng, f.size, false);
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, planetTarget(p));
  const first = meetInLanes(d, makeRng(0), d.bodies.slice(-1))!;
  openGate(d, first, f.delay);
  addLoot(d, rng, star, false);
  return finish(d);
}

export const pulsar: ArchetypeDef = { id: 'pulsar', generate, fallback };
