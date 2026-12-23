import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { lerp, makeRng } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { passBeside } from './chains';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  aimFirstSwings,
  circular,
  createDraft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/** A rest stop: a failed star, a few icy worlds to scoop snacks from, and nothing that bites. */
const TUNING = {
  stageRadius: [440, 500] as const,
  starGap: 4,
  /** Everything here is ice, and all of it has snacks. */
  cast: { planet: 3, comet: 2 } satisfies Cast,
  activity: 0.1,
};

interface Plan {
  radius: number;
  star: number;
  dir: 1 | -1;
  radii: number[];
  orbits: number[];
  angles: number[];
}

const FIXED: Plan = {
  radius: 440,
  star: 0.5,
  dir: 1,
  radii: [2.8, 3.4, 3],
  orbits: [60, 120, 180],
  angles: [1.2, 3.5, 5.8],
};

/** With a plan it builds that layout, without one it draws chains of swings. */
function build(rng: Rng, p: GenParams, plan?: Plan): SystemSpec {
  const t = TABLES.star.brownDwarf;
  const size = plan?.star ?? rng.float();
  const d = createDraft(rng, p, 'brownDwarf', {
    radius: plan?.radius ?? rng.range(...TUNING.stageRadius),
    dir: plan?.dir,
  });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, size),
      tempK: lerp(...t.tempK, size),
      mass: lerp(...t.mass, size),
      lumClass: 'brownDwarf',
      activity: TUNING.activity,
    }),
  );
  if (!plan) {
    const least = star.anchor!.ringRadius + TUNING.starGap;
    const chains = castChains(d, rng, { least, cast: TUNING.cast, classes: ['ice'] });
    if (!chains) return build(rng, p, FIXED);
    chainPickups(rng, d, chains, lootBudget(p));
    return finish(d);
  }
  plan.orbits.forEach((a, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: 'ice', radius: plan.radii[i]! }),
      -1,
      circular(a, keplerBeta(0.1, 60, a), plan.angles[i]!, d.dir),
    );
  });
  fitStage(d, rng);
  passBeside(d);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

const CHECKS: CheckOptions = { idleShipLives: true };

export const brownDwarf: ArchetypeDef = {
  id: 'brownDwarf',
  checks: CHECKS,
  generate: (rng, p) => build(rng, p),
  fallback: (p) =>
    chainFallback(
      p,
      CHECKS,
      (rng) => build(rng, p),
      () => build(makeRng(p.node.seed), p, FIXED),
    ),
};
