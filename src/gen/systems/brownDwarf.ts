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

/** A rest stop: a failed star, a few icy worlds to scoop snacks from, and nothing that bites. */
const TUNING = {
  stageRadius: [440, 540] as const,
  worlds: [2, 4] as const,
  worldRadius: [2.6, 3.6] as const,
  minGap: 12,
  spread: 0.75,
  activity: 0.1,
};

interface Plan {
  radius: number;
  star: number;
  /** Set only when the layout depends on it. */
  dir?: 1 | -1;
  radii: number[];
  orbits: number[];
  angles: number[];
}

function drawPlan(rng: Rng): Plan {
  const star = rng.float();
  const radius = rng.range(...TUNING.stageRadius);
  const radii = Array.from({ length: rng.int(...TUNING.worlds) }, () =>
    rng.range(...TUNING.worldRadius),
  );
  const starRadius = lerp(...TABLES.star.brownDwarf.radius, star);
  const orbits = placeOrbits(rng, {
    inner: anchorFor('dwarfStar', starRadius).ringRadius,
    outer: radius - TABLES.stage.rimMargin,
    count: radii.length,
    minGap: TUNING.minGap,
    spread: TUNING.spread,
    rings: radii.map((r) => anchorFor('planet', r).ringRadius),
  });
  return { radius, star, radii, orbits, angles: orbits.map(() => rng.range(0, TAU)) };
}

const FIXED: Plan = {
  radius: 440,
  star: 0.5,
  dir: 1,
  radii: [2.8, 3.4, 3],
  orbits: [60, 120, 180],
  angles: [1.2, 3.5, 5.8],
};

function build(rng: Rng, p: GenParams, plan: Plan): SystemSpec {
  const t = TABLES.star.brownDwarf;
  const d = createDraft(rng, p, 'brownDwarf', { radius: plan.radius, dir: plan.dir });
  addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, plan.star),
      tempK: lerp(...t.tempK, plan.star),
      mass: lerp(...t.mass, plan.star),
      lumClass: 'brownDwarf',
      activity: TUNING.activity,
    }),
  );
  plan.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: 'ice', radius: plan.radii[i]! }),
      -1,
      circular(a, keplerBeta(0.1, 60, a), plan.angles[i]!, d.dir),
    );
  });
  fitStage(d, rng);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const brownDwarf: ArchetypeDef = {
  id: 'brownDwarf',
  generate: (rng, p) => build(rng, p, drawPlan(rng)),
  fallback: (p) => build(makeRng(p.node.seed), p, FIXED),
};
