import type { Rng } from '@/contracts/core-api';
import type { BodySpec, StarVisual, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  anchorFor,
  createDraft,
  type Draft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  type LooseBody,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  addBelt,
  addPair,
  addPlanet,
  betaAt,
  lockPair,
  type PlanetPlan,
  parLoot,
  planetRing,
  rockRing,
  rollPlanetRadius,
  windStrength,
} from './kit-g4';
import { addPickup, lootBudget, sprinklePickups } from './pickups';
import { radialExtent } from './rails';
import { aimFirstSwings } from './sunlike';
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
  heat: { extent: 3, rate: [0.45, 0.7] as const },
  /** Radii. Inside the heat: a charge costs a scorching. */
  scoop: { inner: 1.6, outer: 2.6, rate: 0.12 },
  /** Radii, and the rapidity a radial crossing at par speed costs. */
  wind: { extent: 4, cost: [0.08, 0.13] as const },
  /** Radii, and rad/s: where exotic matter drifts in the wind. */
  exotic: { at: [2, 2.7] as const, spin: 0.12 },
  pair: {
    chance: 0.3,
    separation: [180, 240] as const,
    massShare: [0.42, 0.58] as const,
    /** Clear space between the two anchor rings. */
    ringGap: 3,
    /** Speed of the stars relative to each other, against a planet's beta1. */
    beta: 0.3,
  },
  planets: [1, 3] as const,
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
  massShare: number;
  pairAngle: number;
  windCost: number;
  planets: PlanetPlan[];
  /** Rocks in the belt, and its distance from the centre. */
  belt: { r: number; count: number } | null;
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 288 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 640,
  stars: [{ radius: 42, tempK: 24000, lumClass: 'giant' }],
  separation: 0,
  massShare: 1,
  pairAngle: 0,
  windCost: 0.09,
  planets: [
    { class: 'rocky', radius: 3, a: 165, angle: 2.8 },
    { class: 'iceGiant', radius: 5.5, a: 250, angle: -0.5 },
  ],
  belt: { r: 202, count: 8 },
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const paired = rng.chance(t.pair.chance);
  const separation = paired ? rng.range(...t.pair.separation) : 0;
  const massShare = paired ? rng.range(...t.pair.massShare) : 1;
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
  const wobble = separation * Math.max(massShare, 1 - massShare);
  const hot = wobble + t.heat.extent * Math.max(...stars.map((s) => s.radius));
  const { halfWidth, clearance, rocks } = t.belt;
  const beltRoom = 2 * (halfWidth + clearance);

  const bodies = Array.from({ length: rng.int(...t.planets) }, () => {
    const cls = rng.pick(['gasGiant', 'iceGiant', 'rocky', 'desert', 'lava'] as const);
    return { class: cls, radius: rollPlanetRadius(rng, cls) };
  });
  const rings = bodies.map((b) => planetRing(b.class, b.radius));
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
    massShare,
    pairAngle: rng.range(0, TAU),
    windCost: rng.range(...t.wind.cost),
    planets: orbits.map((a, i) => ({ ...bodies[i]!, a, angle: rng.range(0, TAU) })),
    // A belt around a pair would circle the barycentre, where there is no body to hold it.
    belt: paired
      ? null
      : {
          r: rng.range(hot + beltRoom / 2, orbits[0]! - rings[0]! - beltRoom / 2),
          count: Math.round(lerp(...rocks, tier)),
        },
  };
}

function blueStar(d: Draft, rng: Rng, star: Layout['stars'][number], name: string): LooseBody {
  const t = TUNING;
  const { radius } = star;
  const share = (radius - t.starRadius[0]) / (t.starRadius[1] - t.starRadius[0]);
  return {
    ...makeStar(rng, { name, ...star, mass: lerp(...t.mass, share), activity: t.activity }),
    // The wide ring of a dwarf, so that a swing can run inside the boost band.
    anchor: anchorFor('dwarfStar', radius),
    heat: { radius: t.heat.extent * radius, rate: lerp(...t.heat.rate, d.tier) },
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
  if (l.stars.length === 1) {
    stars = [addBody(d, blueStar(d, rng, l.stars[0]!, d.name))];
  } else {
    const [a, b] = l.stars.map((s, i) => blueStar(d, rng, s, starName(d.name, i)));
    stars = addPair(d, a!, b!, {
      separation: l.separation,
      massShare: l.massShare,
      beta: t.pair.beta,
      angle: l.pairAngle,
    });
  }
  l.planets.forEach((plan, i) => {
    const beta = keplerBeta(t.beta1, l.planets[0]!.a, plan.a);
    addPlanet(d, rng, plan, planetName(d.name, i), beta);
  });
  fitStage(d);
  sizeToPar(d.bodies, gainTarget(p));
  if (stars.length === 2) lockPair(stars[0]!, stars[1]!);
  if (l !== FALLBACK) aimFirstSwings(d, rng, p);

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
  if (l.belt && guide) {
    const rocks = rockRing(rng, {
      ...l.belt,
      halfWidth: t.belt.halfWidth,
      radius: t.belt.rockRadius,
      jitter: t.belt.jitter,
    });
    addBelt(d, stars[0]!, l.belt.r, betaAt(l.belt.r, guide), rocks);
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
  sprinklePickups(rng, d, budget);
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
