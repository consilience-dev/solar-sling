import type { Rng } from '@/contracts/core-api';
import type { BodySpec, StarVisual, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  addPair,
  anchorFor,
  createDraft,
  type Draft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  type LooseBody,
  makeBarycentre,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  addBelt,
  addPlanet,
  aimLanes,
  betaAt,
  type LitArcs,
  litArcs,
  NO_ARCS,
  type PlanetPlan,
  parLoot,
  planetRing,
  rockRing,
  rollPlanetRadius,
  windStrength,
} from './kit-g4';
import { addPickup, fillArcs, lootBudget, sprinklePickups } from './pickups';
import { radialExtent } from './rails';
import type { ArchetypeDef, GenParams } from './types';

/** Distances marked "radii" are in stellar radii. */
const TUNING = {
  stage: [560, 700] as const,
  starRadius: [40, 70] as const,
  tempK: [20000, 40000] as const,
  mass: [15, 60] as const,
  activity: 0.75,
  wolfRayetChance: 0.35,
  /** Radii. Rate at tier 0 and tier 1. */
  heat: { extent: 3, rate: [0.35, 0.55] as const },
  /** Radii. Inside the heat: a charge costs a scorching. */
  scoop: { inner: 1.6, outer: 2.6, rate: 0.12 },
  /** Radii, and the rapidity a radial crossing at par speed costs. */
  wind: { extent: 4, cost: [0.08, 0.13] as const },
  /** Fuel in the light, where the boost refills, with a snack pod at the end of the inner arc. */
  dive: {
    at: [1.8, 2.05],
    weight: [1, 0.6],
    pieces: 6,
    span: 1.6,
    turn: 0.5,
    dare: 0.8,
  } satisfies LitArcs,
  /** Share of the stage's fuel and snacks on those arcs. */
  diveShare: { fuel: 0.5, snacks: 0.6 },
  /** Radii, and rad/s: where exotic matter drifts in the wind. */
  exotic: { at: [2, 2.7] as const, spin: 0.12 },
  pair: {
    chance: 0.3,
    separation: [180, 240] as const,
    /** Mass of the second star over the first. */
    massRatio: [0.75, 1] as const,
    /** Clear space between the two anchor rings. */
    ringGap: 3,
    /** Speed of the stars relative to each other, against a planet's beta1. */
    beta: 0.55,
    /** Their heat zones overlap, so each brings only this share. */
    heatShare: 0.6,
  },
  /** Clear space between the heat and the outer entry lanes. */
  laneMargin: 4,
  /** A lone star gives no speed, so it needs at least two planets. A pair can do with one. */
  planets: { single: [2, 3] as const, pair: [1, 3] as const },
  minGap: [16, 8] as const,
  beta1: 0.12,
  belt: {
    /** Rocks at tier 0 and tier 1. */
    rocks: [8, 18] as const,
    halfWidth: 5,
    rockRadius: [1, 2] as const,
    jitter: 0.45,
    /** Clear space to the heat zone and to the nearest anchor ring. */
    clearance: 5,
  },
};

interface Layout {
  stage: number;
  /** One star, or two of a pair. */
  stars: { radius: number; tempK: number; lumClass: StarVisual['lumClass'] }[];
  separation: number;
  massRatio: number;
  pairAngle: number;
  windCost: number;
  planets: PlanetPlan[];
  /** Rocks in the belt, and its distance from the centre. */
  belt: { r: number; count: number };
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 288 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 640,
  stars: [{ radius: 42, tempK: 24000, lumClass: 'giant' }],
  separation: 0,
  massRatio: 1,
  pairAngle: 0,
  windCost: 0.09,
  planets: [
    { class: 'rocky', radius: 3, a: 165, angle: 2.8 },
    { class: 'iceGiant', radius: 5.5, a: 275, angle: -0.5 },
  ],
  belt: { r: 220, count: 8 },
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const paired = rng.chance(t.pair.chance);
  const separation = paired ? rng.range(...t.pair.separation) : 0;
  const massRatio = paired ? rng.range(...t.pair.massRatio) : 1;
  const [small, large] = t.starRadius;
  // Two stars must fit their rings into the space between them.
  const widest = paired
    ? Math.min(large, (separation - t.pair.ringGap) / 2 / TABLES.anchor.dwarfStar.ringPerRadius)
    : large;
  const stars = Array.from({ length: paired ? 2 : 1 }, () => {
    const radius = rng.range(small, widest);
    return {
      radius,
      tempK: rng.range(...t.tempK),
      lumClass: rng.chance(t.wolfRayetChance) ? ('wolfRayet' as const) : ('giant' as const),
    };
  });
  const stage = paired ? t.stage[1] - rng.range(0, 40) : rng.range(...t.stage);
  // The lighter star is the second one, so it swings wider.
  const wobble = separation / (1 + massRatio);
  const hot = wobble + t.heat.extent * Math.max(...stars.map((s) => s.radius));
  const { halfWidth, clearance, rocks } = t.belt;
  const beltRoom = 2 * (halfWidth + clearance);

  const bodies = Array.from(
    { length: paired ? rng.int(...t.planets.pair) : rng.int(...t.planets.single) },
    () => {
      const cls = rng.pick(['gasGiant', 'iceGiant', 'rocky', 'desert', 'lava'] as const);
      return { class: cls, radius: rollPlanetRadius(rng, cls) };
    },
  );
  const rings = bodies.map((b) => planetRing(b.radius));
  const orbits = placeOrbits(rng, {
    inner: hot + beltRoom,
    outer: stage - TABLES.stage.rimMargin,
    count: bodies.length,
    minGap: lerp(...t.minGap, tier),
    rings,
    spread: 0.85,
  });
  return {
    stage,
    stars,
    separation,
    massRatio,
    pairAngle: rng.range(0, TAU),
    windCost: rng.range(...t.wind.cost),
    planets: orbits.map((a, i) => ({ ...bodies[i]!, a, angle: rng.range(0, TAU) })),
    belt: {
      r: rng.range(hot + beltRoom / 2, orbits[0]! - rings[0]! - beltRoom / 2),
      count: Math.round(lerp(...rocks, tier)),
    },
  };
}

function blueStar(
  d: Draft,
  rng: Rng,
  star: Layout['stars'][number],
  name: string,
  heatShare = 1,
): LooseBody {
  const t = TUNING;
  const { radius } = star;
  const share = (radius - t.starRadius[0]) / (t.starRadius[1] - t.starRadius[0]);
  return {
    ...makeStar(rng, { name, ...star, mass: lerp(...t.mass, share), activity: t.activity }),
    // The wide ring of a dwarf, so that a swing can run inside the boost band.
    anchor: anchorFor('dwarfStar', radius),
    heat: { radius: t.heat.extent * radius, rate: heatShare * lerp(...t.heat.rate, d.tier) },
    scoop: {
      inner: t.scoop.inner * radius,
      outer: t.scoop.outer * radius,
      resource: 'boost',
      rate: t.scoop.rate,
    },
  };
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec {
  const t = TUNING;
  const d = createDraft(rng, p, 'blueGiant', { radius: l.stage, dir: l.dir });
  let stars: BodySpec[];
  let centre: BodySpec;
  if (l.stars.length === 1) {
    centre = addBody(d, blueStar(d, rng, l.stars[0]!, d.name));
    stars = [centre];
  } else {
    const [a, b] = l.stars.map((s, i) =>
      blueStar(d, rng, s, starName(d.name, i), t.pair.heatShare),
    );
    stars = addPair(d, a!, b!, {
      separation: l.separation,
      massRatio: l.massRatio,
      relBeta: t.pair.beta,
      angle: l.pairAngle,
    });
    centre = addBody(d, makeBarycentre(rng, `${d.name} AB buoy`));
  }
  l.planets.forEach((plan, i) => {
    const beta = keplerBeta(t.beta1, l.planets[0]!.a, plan.a);
    addPlanet(d, rng, plan, planetName(d.name, i), beta);
  });
  if (l !== FALLBACK) {
    fitStage(d, rng);
    // The outer lanes stay out of the light, or no lane would be safe.
    const hot = Math.max(...stars.map((s) => (s.orbit?.a ?? 0) + s.heat!.radius));
    d.radius = Math.max(d.radius, (hot + t.laneMargin) / TABLES.stage.laneOffset);
  }
  sizeToPar(d.bodies, gainTarget(p));
  aimLanes(d, rng);

  for (const star of stars) {
    const end = Math.min(
      t.wind.extent * star.radius,
      d.radius - radialExtent(d.bodies, star.id).hi,
    );
    d.fields.push({
      kind: 'wind',
      body: star.id,
      // Two winds blow at once in a pair, so each brings half.
      strength: windStrength(p, l.windCost / stars.length, star.radius, end),
      radius: end,
    });
  }

  const guide = d.bodies.find((b) => b.kind === 'planet');
  if (guide) {
    const rocks = rockRing(rng, {
      ...l.belt,
      halfWidth: t.belt.halfWidth,
      radius: t.belt.rockRadius,
      jitter: t.belt.jitter,
    });
    addBelt(d, centre, l.belt.r, betaAt(l.belt.r, guide), rocks);
  }

  const budget = lootBudget(p);
  const exotic = parLoot(budget, 'exotic');
  const host = rng.pick(stars);
  if (exotic > 0) {
    addPickup(d, 'exotic', exotic, {
      body: host.id,
      r: rng.range(...t.exotic.at) * host.radius,
      angle0: rng.range(0, TAU),
      angVel: d.dir * t.exotic.spin,
    });
  }
  const { inner, outer } = litArcs(d, rng, p, host, t.dive);
  fillArcs(d, [inner, outer], { fuel: t.diveShare.fuel * parLoot(budget, 'fuel') }, () => ['fuel']);
  addPickup(d, 'snacks', t.diveShare.snacks * parLoot(budget, 'snacks'), inner.beyond);
  // The rest waits at the planets, in the cold.
  const least = Object.fromEntries(stars.map((star) => [star.id, NO_ARCS]));
  sprinklePickups(rng, d, budget, { least });
  return finish(d);
}

/**
 * One or two fierce stars. Boost charges refill in the light close in, exactly where the hull cooks,
 * and the wind shoves the ship back out. The planets are far away and few.
 */
export const blueGiant: ArchetypeDef = {
  id: 'blueGiant',
  generate: (rng, p) => build(rng, p, roll(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FALLBACK),
};
