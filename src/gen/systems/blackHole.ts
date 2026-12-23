/**
 * A stellar black hole. The spin pays more the closer the ship swings, the inward spiral starts at three
 * horizon radii, and the horizon ends the run: the whole stage asks how long you dare to hold on.
 *
 * Spin and orbits turn the same way. From the centre lane, pass the hole on the right (east) to gain
 * when the system turns counter-clockwise, on the left when it turns clockwise. The other side brakes.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { makeRng, TAU } from '@/core';
import {
  addBody,
  addPair,
  aimAtLane,
  aimPair,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  isGiant,
  keplerBeta,
  makeCompact,
  makePlanet,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  between,
  corewardLine,
  laneOffset,
  meetInLanes,
  movers,
  pickDir,
  pieces,
  shiftToLane,
  softening,
  spinCoupling,
  stock,
  topUp,
  wellStrength,
  withOpenPort,
} from './kit-g5';
import { lootBudget } from './pickups';
import type { PlanetClass } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Stage radius for a lone hole and for one with a companion star. */
  radius: { lone: [450, 540] as const, pair: [540, 650] as const },
  horizon: [4, 10] as const,
  spin: [0.6, 0.95] as const,
  mass: [5, 20] as const,
  companionChance: 0.5,
  /** Planets of a lone hole, which has nothing else that moves, and of a pair. */
  planets: { lone: [1, 2] as const, pair: [0, 2] as const },
  /**
   * How far outside the outer lanes their planet orbits, in anchor rings. Close to the lane it meets ships
   * level with the centre, so that a plain quarter turn flies past the horizon instead of into it.
   */
  laneReach: [-0.6, -0.3] as const,
  planetClasses: ['ice', 'rocky', 'gasGiant', 'iceGiant'] as const,
  minGap: [12, 6] as const,
  spread: [0.9, 0.7] as const,
  beta1: 0.2,
  star: {
    radius: [14, 21] as const,
    tempK: [4600, 6400] as const,
    /** The hole's distance from the common centre as a share of the separation. */
    holeShare: [0.05, 0.1] as const,
    /** Room kept between the hole's ring and the star's, enough for a planet. */
    minRoom: 60,
    /** Its orbit runs just inside the outer lanes: it can be caught from there and blocks neither. In rings. */
    laneReach: [-0.9, -0.4] as const,
  },
  /** Everything below in horizon radii. */
  diskOuter: [7, 9] as const,
  /** Half a turn at this distance, in the spin sense, gives `spinGain` times the par gain. */
  spinAt: 2.4,
  spinGain: 0.45,
  /** Inward spiral at the anchor minimum, su/s. Holding on for a full turn from `spinAt` ends in the horizon. */
  decayRate: 8,
  /** A par ship passing at `bendAt` turns by this angle, rad. */
  bendAt: 5,
  bend: [0.42, 0.6] as const,
  /** The well ends here, or before it touches the outer lanes. */
  wellReach: 26,
  wellLaneGap: 12,
  exotic: { r: 2.5, angVel: 0.5 },
  snack: { r: 3.6, angVel: 0.4, riskyChance: [0.15, 0.65] as const },
  fallback: {
    radius: 500,
    size: 0.4,
    orbits: [122, 213] as const,
    angles: [2.6, -0.5] as const,
    radii: [3, 5.5] as const,
    classes: ['ice', 'gasGiant'] as const,
  },
};

function makeHole(d: Draft, rng: Rng, size: number) {
  const { p } = d;
  const t = TUNING;
  const horizon = between(t.horizon, size);
  const diskOuter = between(t.diskOuter, rng.float()) * horizon;
  const loose = makeCompact(rng, 'blackHole', {
    name: d.name,
    mass: between(t.mass, size),
    horizon,
    spin: between(t.spin, rng.float()),
  });
  if (loose.visual.type === 'blackHole' && loose.visual.disk) loose.visual.disk.outer = diskOuter;
  return {
    ...loose,
    heat: { ...loose.heat!, radius: diskOuter },
    spin: spinCoupling(p, {
      r: t.spinAt * horizon,
      minRadius: loose.anchor!.minRadius,
      zoneRadius: TABLES.compact.holeSpinZone * horizon,
      gain: t.spinGain * p.dwPar,
      sense: d.dir,
    }),
    decay: { ...loose.decay!, rate: t.decayRate },
  };
}

function addWell(d: Draft, hole: BodySpec, bend: number): void {
  const t = TUNING;
  const maxRadius = Math.min(
    t.wellReach * hole.radius,
    laneOffset(d) - (hole.orbit?.a ?? 0) - t.wellLaneGap,
  );
  d.fields.push({
    kind: 'gravity',
    body: hole.id,
    mu: wellStrength(d.p, t.bendAt * hole.radius, bend, maxRadius),
    soft: softening(hole.radius),
    maxRadius,
  });
}

const orbiterTarget = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, gainTarget(p) - TUNING.spinGain * p.dwPar);

function addLoot(d: Draft, rng: Rng, hole: BodySpec, risky: boolean): void {
  const { exotic, snack } = TUNING;
  const budget = lootBudget(d.p);
  stock(d, 'exotic', budget.exotic ?? 0, [
    {
      body: hole.id,
      r: exotic.r * hole.radius,
      angle0: rng.range(0, TAU),
      angVel: d.dir * exotic.angVel,
    },
  ]);
  const count = pieces(budget, 'snacks');
  const close = Array.from({ length: count }, (_, i) => ({
    body: hole.id,
    r: snack.r * hole.radius,
    angle0: (TAU * i) / count,
    angVel: d.dir * snack.angVel,
  }));
  const open = corewardLine(d, count, movers(rng, d)[0]);
  stock(d, 'snacks', budget.snacks ?? 0, risky ? close : open);
  topUp(rng, d);
}

function layOut(rng: Rng, p: GenParams, paired: boolean): SystemSpec {
  const { tier } = p.node;
  const t = TUNING;
  const [fewest, most] = paired ? t.planets.pair : t.planets.lone;
  const planetCount = rng.int(fewest, most);
  const d = createDraft(rng, p, 'blackHole', {
    radius: between(paired ? t.radius.pair : t.radius.lone, rng.float()),
    // With a single body for the outer lanes, it serves the default lane and has to come toward the ship.
    dir: planetCount > 1 && !paired ? pickDir(rng) : 1,
  });
  const looseHole = makeHole(d, rng, rng.float());
  const holeRing = looseHole.anchor!.ringRadius;
  const edge = d.radius - TABLES.stage.rimMargin;

  let hole: BodySpec;
  let star: BodySpec | null = null;
  let separation = 0;
  if (paired) {
    const size = rng.float();
    const looseStar = makeStar(rng, {
      name: starName(d.name, 1),
      radius: between(t.star.radius, size),
      tempK: between(t.star.tempK, size),
      mass: between(TABLES.star.sunlike.mass, size),
    });
    const starRing = looseStar.anchor!.ringRadius;
    const nearest = holeRing + starRing + t.star.minRoom;
    const share = rng.range(...t.star.holeShare);
    const wanted = laneOffset(d) + rng.range(...t.star.laneReach) * starRing;
    separation = Math.max(nearest, wanted / (1 - share));
    [hole, star] = addPair(d, looseHole, looseStar, {
      separation,
      massRatio: share / (1 - share),
      relBeta: keplerBeta(t.beta1, holeRing, separation),
      angle: rng.range(0, TAU),
    });
  } else {
    hole = addBody(d, looseHole);
  }

  // Planets circle the hole. With a companion they stay between the two, where orbits are stable.
  const outer = star ? separation - star.anchor!.ringRadius : edge;
  const classes: PlanetClass[] = [];
  const radii: number[] = [];
  for (let i = planetCount; i > 0; i--) {
    const cls = rng.pick(t.planetClasses);
    classes.push(cls);
    radii.push(
      between(isGiant(cls) ? TABLES.planet.giantRadius : TABLES.planet.rockyRadius, rng.float()),
    );
  }
  const rings = radii.map((r) => anchorFor('planet', r).ringRadius);
  const room = {
    inner: holeRing,
    outer,
    minGap: between(t.minGap, tier),
  };
  const spread = between(t.spread, tier);
  const orbits = placeOrbits(rng, { ...room, count: radii.length, spread, rings });
  if (!star) shiftToLane(d, orbits, rings, { ...room, reach: t.laneReach });
  const planets = orbits.map((a, i) =>
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: classes[i]!, radius: radii[i]! }),
      star ? hole.id : -1,
      circular(a, keplerBeta(t.beta1, holeRing, a), rng.range(0, TAU), d.dir),
    ),
  );

  sizeToPar(d.bodies, orbiterTarget(p));
  if (star) {
    // It passes on the far side of the ship: a swing round something this big turns outward, not at the hole.
    const lane = d.dir > 0 ? -1 : 1;
    aimAtLane(d, rng, star, lane * laneOffset(d), lane);
    aimPair(star, hole);
  } else {
    meetInLanes(d, rng, planets);
  }
  addWell(d, hole, rng.range(...t.bend));
  addLoot(d, rng, hole, rng.chance(between(t.snack.riskyChance, tier)));
  return finish(d);
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  // Outside the redraws, or the kind that needs more of them would become rare.
  const paired = rng.chance(TUNING.companionChance);
  return withOpenPort(rng, p, (r) => layOut(r, p, paired));
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'blackHole', { radius: f.radius, dir: 1 });
  const hole = addBody(d, makeHole(d, makeRng(0), f.size));
  f.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]!, d.dir),
    );
  });
  sizeToPar(d.bodies, orbiterTarget(p));
  meetInLanes(d, makeRng(0), d.bodies.slice(-1));
  addWell(d, hole, TUNING.bend[0]);
  addLoot(d, rng, hole, false);
  return finish(d);
}

export const blackHole: ArchetypeDef = { id: 'blackHole', generate, fallback };
