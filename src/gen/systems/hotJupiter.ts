import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  aimFirstSwings,
  anchorFor,
  circular,
  createDraft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/** 51 Pegasi style: one huge, fast, hot prize close to the star and little else. */
const TUNING = {
  stageRadius: { calm: 530, tight: 460, spread: 30 },
  star: { radius: [20, 26] as const, tempK: [5400, 6900] as const, mass: [1, 1.5] as const },
  giant: {
    radius: [4.6, 5.8] as const,
    /** Orbit in stellar radii at tier 0 and tier 1: harder systems run it hotter. */
    orbit: [1.88, 1.7] as const,
    orbitJitter: 0.03,
    scoopMul: 1.8,
  },
  others: [2, 3] as const,
  /** No planets this close to the star's ring: the giant swept the area clean. */
  clearedGap: 45,
  minGap: 14,
};

interface Plan {
  radius: number;
  star: number;
  /** Set only when the layout depends on it. */
  dir?: 1 | -1;
  giantRadius: number;
  /** In stellar radii. */
  giantOrbit: number;
  radii: number[];
  orbits: number[];
  angles: number[];
}

function drawPlan(rng: Rng, p: GenParams): Plan {
  const { tier } = p.node;
  const { stageRadius: s, giant } = TUNING;
  const star = rng.float();
  const radius = lerp(s.calm, s.tight, tier) + rng.range(-s.spread, s.spread);
  const radii = Array.from({ length: rng.int(...TUNING.others) }, () =>
    rng.range(...TABLES.planet.rockyRadius),
  );
  const starRing = anchorFor('dwarfStar', lerp(...TUNING.star.radius, star)).ringRadius;
  const orbits = placeOrbits(rng, {
    inner: starRing + TUNING.clearedGap,
    outer: radius - TABLES.stage.rimMargin,
    count: radii.length,
    minGap: TUNING.minGap,
    rings: radii.map((r) => anchorFor('planet', r).ringRadius),
  });
  return {
    radius,
    star,
    giantRadius: rng.range(...giant.radius),
    giantOrbit: lerp(...giant.orbit, tier) + rng.range(-giant.orbitJitter, giant.orbitJitter),
    radii,
    orbits,
    angles: [rng.range(0, TAU), ...orbits.map(() => rng.range(0, TAU))],
  };
}

const FIXED: Plan = {
  radius: 460,
  star: 0.5,
  dir: 1,
  giantRadius: 5.2,
  giantOrbit: 1.85,
  radii: [2.8, 3.2],
  orbits: [122, 180],
  angles: [4.4, 3.3, 5.9],
};

function build(rng: Rng, p: GenParams, plan: Plan): SystemSpec {
  const t = TUNING.star;
  const d = createDraft(rng, p, 'hotJupiter', { radius: plan.radius, dir: plan.dir });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, plan.star),
      tempK: lerp(...t.tempK, plan.star),
      mass: lerp(...t.mass, plan.star),
    }),
  );
  const a1 = plan.giantOrbit * star.radius;
  const orbitAt = (a: number, i: number) =>
    circular(a, keplerBeta(0.3, a1, a), plan.angles[i]!, d.dir);
  const giant = addBody(
    d,
    makePlanet(rng, { name: planetName(d.name, 0), class: 'gasGiant', radius: plan.giantRadius }),
    -1,
    orbitAt(a1, 0),
  );
  giant.scoop!.rate *= TUNING.giant.scoopMul;
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i + 1),
      class: rng.pick(['rocky', 'desert', 'terran', 'ice'] as const),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, orbitAt(a, i + 1));
  });
  fitStage(d, rng);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const hotJupiter: ArchetypeDef = {
  id: 'hotJupiter',
  // The giant (body 1) lives inside the ring of its star (body 0).
  checks: { allowRings: [[0, 1]] },
  generate: (rng, p) => build(rng, p, drawPlan(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FIXED),
};
