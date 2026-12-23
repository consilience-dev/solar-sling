import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU, tanh } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { passBeside } from './chains';
import { type CheckOptions, chainFallback, turnUntilSurvivable } from './checks';
import {
  addBody,
  aimFirstSwings,
  circular,
  createDraft,
  finish,
  fitStage,
  gainTarget,
  gainUnit,
  keplerBeta,
  makePlanet,
  makeStar,
  planetName,
  sizeToPar,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/** 51 Pegasi style: one huge, fast, hot prize close to the star and little else. */
const TUNING = {
  stageRadius: { calm: 485, tight: 455, spread: 22 },
  star: { radius: [20, 26] as const, tempK: [5400, 6900] as const, mass: [1, 1.5] as const },
  giant: {
    radius: [4.6, 5.8] as const,
    /** Orbit in stellar radii at tier 0 and tier 1: harder systems run it hotter. */
    orbit: [1.88, 1.7] as const,
    orbitJitter: 0.03,
    scoopMul: 1.8,
  },
  /** Nothing this close to the star's ring: the giant swept the area clean. */
  clearedGap: 20,
  /** The leftovers of its journey inward: more rubble than worlds. */
  cast: { planet: 3, asteroid: 4, comet: 2, wreck: 1 } satisfies Cast,
  classes: ['rocky', 'desert', 'terran', 'ice'] as const,
  /** In units of par: the biggest swing the rules allow. The chains share the rest. */
  giantGain: 0.35,
};

interface Plan {
  radius: number;
  star: number;
  dir: 1 | -1;
  giantRadius: number;
  /** In stellar radii. */
  giantOrbit: number;
  radii: number[];
  orbits: number[];
  angles: number[];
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

/** With a plan it builds that layout, without one it draws chains of swings. */
function build(rng: Rng, p: GenParams, plan?: Plan): SystemSpec {
  const { star: t, stageRadius: s, giant: g } = TUNING;
  const { tier } = p.node;
  const size = plan?.star ?? rng.float();
  const d = createDraft(rng, p, 'hotJupiter', {
    radius: plan?.radius ?? lerp(s.calm, s.tight, tier) + rng.range(-s.spread, s.spread),
    dir: plan?.dir,
  });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, size),
      tempK: lerp(...t.tempK, size),
      mass: lerp(...t.mass, size),
    }),
  );
  const orbit =
    plan?.giantOrbit ?? lerp(...g.orbit, tier) + rng.range(-g.orbitJitter, g.orbitJitter);
  const a1 = orbit * star.radius;
  const beta1 = plan ? 0.3 : tanh(TUNING.giantGain * gainUnit(p));
  const giant = addBody(
    d,
    makePlanet(rng, {
      name: planetName(d.name, 0),
      class: 'gasGiant',
      radius: plan?.giantRadius ?? rng.range(...g.radius),
    }),
    -1,
    circular(a1, beta1, plan?.angles[0] ?? rng.range(0, TAU), d.dir),
  );
  giant.scoop!.rate *= g.scoopMul;
  if (!plan) {
    const least = star.anchor!.ringRadius + TUNING.clearedGap;
    const { cast, classes } = TUNING;
    const chains = castChains(d, rng, { least, cast, classes });
    if (!chains) return build(rng, p, FIXED);
    chainPickups(rng, d, chains, lootBudget(p), [{ body: giant, worth: 1 }]);
    return finish(d);
  }
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i + 1),
      class: rng.pick(TUNING.classes),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, circular(a, keplerBeta(beta1, a1, a), plan.angles[i + 1]!, d.dir));
  });
  fitStage(d, rng);
  passBeside(d);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

const CHECKS: CheckOptions = { allowRings: [[0, 1]], idleShipLives: true };

export const hotJupiter: ArchetypeDef = {
  id: 'hotJupiter',
  // The giant (body 1) lives inside the ring of its star (body 0).
  checks: CHECKS,
  generate: (rng, p) => build(rng, p),
  fallback: (p) =>
    chainFallback(
      p,
      CHECKS,
      (rng) => build(rng, p),
      () =>
        turnUntilSurvivable(p, (turn) =>
          build(makeRng(p.node.seed), p, { ...FIXED, angles: FIXED.angles.map((a) => a + turn) }),
        ),
    ),
};
