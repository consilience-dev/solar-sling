import type { Rng } from '@/contracts/core-api';
import type { BodySpec, FlareEvent, StarVisual, SystemSpec } from '@/contracts/system';
import { atan2, clamp, cos, lerp, makeRng, PI, sin, TAU } from '@/core';
import {
  addBody,
  addPair,
  aimBody,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  laneTime,
  makeBarycentre,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  AIM_TRIES,
  addPlanet,
  type PlanetPlan,
  parLoot,
  planetRing,
  portIsClear,
  rollPlanetRadius,
  swingLoot,
} from './kit-g4';
import { addPickup, lootBudget, pickupArc, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stage: [650, 700] as const,
  pair: {
    separation: [70, 110] as const,
    /** Mass of the second star over the first. */
    massRatio: [0.6, 1] as const,
    radius: [10, 20] as const,
    tempK: [3900, 6600] as const,
    mass: [0.6, 1.3] as const,
    ringGap: 3,
    /** Speed of the two stars relative to each other. */
    beta: 0.5,
    /** Distance of their barycentre from the middle of the stage. */
    offset: [100, 150] as const,
    planets: [1, 2] as const,
    /** Planets start this many separations out, and end here. */
    nearest: 1.6,
    farthest: 265,
    planetBeta: 0.3,
    /** How far beside the lane the outermost planet passes, as a share of its ring. */
    aim: [0.35, 0.8] as const,
  },
  third: {
    radius: [9, 13] as const,
    tempK: [2700, 3700] as const,
    mass: 0.2,
    activity: 0.9,
    distance: [380, 480] as const,
    planets: [1, 2] as const,
    farthest: 160,
    planetBeta: 0.22,
    /** How far beside its lane the star stands when a ship at par gets there, as a share of its ring. */
    aim: [0.7, 0.9] as const,
  },
  minGap: [12, 5] as const,
  /** Slow drift of the two arenas around each other: speed of the third star. */
  driftBeta: 0.05,
  /** Small red stars flare. Only from this tier on. */
  flares: {
    fromTier: 0.4,
    first: 5,
    until: 150,
    every: [9, 6] as const,
    warn: 1.5,
    halfWidth: 0.4,
    speed: 40,
    thickness: 5,
  },
  /** Share of the scrap at the balance point between the two close stars, and where exactly. */
  stash: { share: 0.4, pieces: 3, r: 5 },
};

interface StarPlan {
  radius: number;
  tempK: number;
}
interface Layout {
  stage: number;
  pair: [StarPlan, StarPlan];
  separation: number;
  massRatio: number;
  pairAngle: number;
  offset: number;
  third: StarPlan;
  distance: number;
  /** Orbits around the pair's barycentre, and around the third star. */
  pairPlanets: PlanetPlan[];
  thirdPlanets: PlanetPlan[];
  dir?: 1 | -1;
}

/** The pair's planet sweeps just inside the port lane at 0.45 R = 315 su, which is safe at every tier. */
const FALLBACK: Layout = {
  stage: 700,
  pair: [
    { radius: 15, tempK: 5600 },
    { radius: 13, tempK: 4600 },
  ],
  separation: 80,
  massRatio: 0.8,
  pairAngle: 0.4,
  offset: 100,
  third: { radius: 11, tempK: 3100 },
  distance: 410,
  pairPlanets: [{ class: 'terran', radius: 3.2, a: 222, angle: 2.6 }],
  thirdPlanets: [{ class: 'rocky', radius: 2.6, a: 64, angle: 3.6 }],
  dir: 1,
};

const starRing = (radius: number) => anchorFor('dwarfStar', radius).ringRadius;

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const minGap = lerp(...t.minGap, p.node.tier);
  const separation = rng.range(...t.pair.separation);
  const widest = Math.min(
    t.pair.radius[1],
    (separation - t.pair.ringGap) / 2 / TABLES.anchor.dwarfStar.ringPerRadius,
  );
  const closeStar = (): StarPlan => {
    const size = rng.float();
    return { radius: lerp(t.pair.radius[0], widest, size), tempK: lerp(...t.pair.tempK, size) };
  };
  const planetsBetween = (inner: number, outer: number, count: number): PlanetPlan[] => {
    const bodies = Array.from({ length: count }, () => {
      const cls = rng.pick(['terran', 'rocky', 'desert', 'ice', 'ocean', 'lava'] as const);
      return { class: cls, radius: rollPlanetRadius(rng, cls) };
    });
    const orbits = placeOrbits(rng, {
      inner,
      outer,
      count,
      minGap,
      rings: bodies.map((b) => planetRing(b.radius)),
    });
    return orbits.map((a, i) => ({ ...bodies[i]!, a, angle: rng.range(0, TAU) }));
  };
  const third = { radius: rng.range(...t.third.radius), tempK: rng.range(...t.third.tempK) };
  return {
    stage: rng.range(...t.stage),
    pair: [closeStar(), closeStar()],
    separation,
    massRatio: rng.range(...t.pair.massRatio),
    pairAngle: rng.range(0, TAU),
    offset: rng.range(...t.pair.offset),
    third,
    distance: rng.range(...t.third.distance),
    pairPlanets: planetsBetween(
      t.pair.nearest * separation,
      t.pair.farthest,
      rng.int(...t.pair.planets),
    ),
    thirdPlanets: planetsBetween(
      starRing(third.radius),
      t.third.farthest,
      rng.int(...t.third.planets),
    ),
  };
}

/** Flares that stay inside the third star's own arena. */
function addFlares(d: Draft, rng: Rng, star: BodySpec, range: number): void {
  const f = TUNING.flares;
  const events: FlareEvent[] = [];
  const every = lerp(...f.every, d.tier);
  for (let t0 = f.first + rng.range(0, every); t0 < f.until; t0 += every * rng.range(0.8, 1.2)) {
    events.push({
      t0,
      warn: f.warn,
      angle: rng.range(-PI, PI),
      halfWidth: f.halfWidth,
      speed: f.speed,
      range,
      thickness: f.thickness,
    });
  }
  d.hazards.push({ kind: 'flare', body: star.id, damage: 1, events });
}

/**
 * Times both arenas for a ship at par: the third star stands beside one outer lane when the ship gets
 * there, and the outermost planet of the pair passes the other one.
 */
function aimArenas(d: Draft, rng: Rng, third: BodySpec, buoy: BodySpec, planet?: BodySpec): void {
  const t = TUNING;
  const mirror = (angle: number) => (d.dir > 0 ? angle : PI - angle);
  const side = () => (rng.chance(0.5) ? 1 : -1);
  const laneX = TABLES.stage.laneOffset * d.radius;
  const distance = third.orbit!.a;
  const beside = rng.range(...t.third.aim) * third.anchor!.ringRadius * side();
  const thirdX = Math.min(laneX + beside, distance);
  const thirdY = Math.sqrt(distance * distance - thirdX * thirdX);
  const angle = mirror(atan2(thirdY, thirdX));
  const arrival = laneTime(d, laneX, thirdY);
  aimBody(third, angle, arrival);
  aimBody(buoy, angle + PI, arrival);
  if (!planet) return;
  const { a } = planet.orbit!;
  const lane = -d.dir * laneX;
  const offset = rng.range(...t.pair.aim) * planet.anchor!.ringRadius * side();
  const x = clamp(lane + offset - buoy.orbit!.a * cos(angle + PI), -a, a);
  const y = -Math.sqrt(a * a - x * x);
  aimBody(planet, atan2(y, x), laneTime(d, lane, y + buoy.orbit!.a * sin(angle + PI)));
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec {
  const t = TUNING;
  const d = createDraft(rng, p, 'triple', { radius: l.stage, dir: l.dir });
  const mirror = (angle: number) => (d.dir > 0 ? angle : PI - angle);
  const makeOne = (plan: StarPlan, index: number, mass: number, activity?: number) =>
    makeStar(rng, {
      name: starName(d.name, index),
      ...plan,
      mass,
      activity,
      lumClass: 'dwarf' satisfies StarVisual['lumClass'],
    });

  const third = addBody(
    d,
    makeOne(l.third, 2, t.third.mass, t.third.activity),
    -1,
    circular(l.distance, t.driftBeta, 0, d.dir),
  );
  // The balance point of the close pair needs a body to hang the pair on: a harmless buoy.
  const buoy = addBody(
    d,
    makeBarycentre(rng, `${d.name} AB buoy`),
    -1,
    circular(l.offset, (t.driftBeta * l.offset) / l.distance, PI, d.dir),
  );
  addPair(
    d,
    makeOne(l.pair[0], 0, rng.range(...t.pair.mass)),
    makeOne(l.pair[1], 1, rng.range(...t.pair.mass)),
    {
      separation: l.separation,
      massRatio: l.massRatio,
      relBeta: t.pair.beta,
      angle: l.pairAngle,
      parent: buoy.id,
    },
  );
  const planetsOf = (plans: PlanetPlan[], parent: BodySpec, beta1: number, from: number) =>
    plans.map((plan, i) =>
      addPlanet(
        d,
        rng,
        { ...plan, angle: mirror(plan.angle) },
        planetName(d.name, from + i),
        keplerBeta(beta1, plans[0]!.a, plan.a),
        parent.id,
      ),
    );
  const pairPlanets = planetsOf(l.pairPlanets, buoy, t.pair.planetBeta, 0);
  const thirdPlanets = planetsOf(l.thirdPlanets, third, t.third.planetBeta, pairPlanets.length);

  sizeToPar(d.bodies, gainTarget(p));
  // Ship in from below, pair first, then across to the third star on the side that moves coreward.
  for (let i = 0; i < AIM_TRIES; i++) {
    aimArenas(d, rng, third, buoy, pairPlanets.at(-1));
    if (portIsClear(d)) break;
  }

  if (p.node.tier > t.flares.fromTier && l !== FALLBACK) {
    const last = thirdPlanets.at(-1);
    addFlares(d, rng, third, last ? last.orbit!.a + last.anchor!.ringRadius : t.third.farthest);
  }

  const budget = lootBudget(p);
  const scrap = parLoot(budget, 'scrap');
  const { share, pieces, r } = t.stash;
  for (const spot of pickupArc(buoy.id, r, 0, (TAU * (pieces - 1)) / pieces, pieces)) {
    if (scrap > 0) addPickup(d, 'scrap', (scrap * share) / pieces, spot);
  }
  const planets = [...pairPlanets, ...thirdPlanets];
  swingLoot(d, planets, 'scrap', scrap * (1 - share));
  // Fuel for the long transfer waits on the outermost planet of the pair.
  swingLoot(d, pairPlanets.slice(-1), 'fuel', parLoot(budget, 'fuel'), 0.85);
  swingLoot(d, thirdPlanets.slice(0, 1), 'snacks', parLoot(budget, 'snacks'), 0.85);
  sprinklePickups(rng, d, budget);
  return finish(d);
}

/**
 * Two arenas in one stage: a close pair of moving stars with a planet or two, and far across the
 * stage a small flaring star with planets of its own.
 */
export const triple: ArchetypeDef = {
  id: 'triple',
  generate: (rng, p) => build(rng, p, roll(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FALLBACK),
};
