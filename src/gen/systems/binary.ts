import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { derive, lerp, makeRng, tanh } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import type { Chains } from './chains';
import { type CheckOptions, chainFallback, idleShipLives } from './checks';
import {
  addBody,
  addPair,
  aimAtLane,
  aimFirstSwings,
  aimPair,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  gainUnit,
  keplerBeta,
  makePlanet,
  makeStar,
  parEntryW,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import { addPickup, lootBudget, sprinklePickups } from './pickups';
import type { PlanetClass } from './tables';
import type { ArchetypeDef, GenParams } from './types';

/** Kepler-16 style: two suns that move, so swinging a star gives speed, with planets around both. */
const TUNING = {
  fallbackTries: 12,
  stageRadius: [455, 505] as const,
  massRatio: [0.5, 1] as const,
  /** Separation at tier 0 and tier 1: harder pairs are tighter. */
  separation: { calm: 100, tight: 84, spread: 4 },
  /** In units of par: the lighter sun is the biggest swing the rules allow. */
  sunGain: 0.35,
  starGap: [10, 5] as const,
  primaryRadius: [15, 22] as const,
  /** Stellar radius goes about as mass, temperature more gently. */
  tempK: { base: 3300, perRadius: 145 },
  /** Circumbinary orbits are only stable well outside the pair. */
  stableFrom: 2.5,
  cast: { planet: 5, giant: 2, asteroid: 3, comet: 2, wreck: 1 } satisfies Cast,
  classes: ['terran', 'desert', 'rocky', 'ocean', 'ice'] as const,
};

interface Plan {
  radius: number;
  dir: 1 | -1;
  separation: number;
  massRatio: number;
  primaryRadius: number;
  planets: { class: PlanetClass; radius: number; a: number; angle: number }[];
}

const FIXED: Plan = {
  radius: 700,
  dir: 1,
  separation: 100,
  massRatio: 0.8,
  primaryRadius: 18,
  // Inside the outer lanes at 0.45 R = 315 su.
  planets: [
    { class: 'terran', radius: 3.2, a: 250, angle: 3.4 },
    { class: 'desert', radius: 3, a: 308, angle: 5.9 },
  ],
};

/** The stars shrink together when their rings would touch. */
function addSuns(
  d: Draft,
  rng: Rng,
  plan: Pick<Plan, 'separation' | 'massRatio' | 'primaryRadius'>,
): [BodySpec, BodySpec] {
  const { separation, massRatio } = plan;
  const { ringPerRadius } = TABLES.anchor.dwarfStar;
  const room = (separation - lerp(...TUNING.starGap, d.tier)) / ringPerRadius;
  const shrink = Math.min(1, room / (plan.primaryRadius * (1 + massRatio)));
  const [a, b] = [1, massRatio].map((mass, i) => {
    const radius = plan.primaryRadius * mass * shrink;
    const tempK = TUNING.tempK.base + TUNING.tempK.perRadius * radius;
    return makeStar(rng, { name: starName(d.name, i), radius, tempK, mass });
  });
  // The lighter one takes the larger share of the relative speed.
  const relBeta = (1 + massRatio) * tanh(TUNING.sunGain * gainUnit(d.p));
  return addPair(d, a!, b!, { separation, massRatio, relBeta, angle: 0 });
}

/** With a plan it builds that layout, without one it draws chains of swings around the pair. */
function build(rng: Rng, p: GenParams, plan?: Plan): SystemSpec {
  const t = TUNING;
  const d = createDraft(rng, p, 'binary', {
    radius: plan?.radius ?? rng.range(...t.stageRadius),
    dir: plan?.dir,
  });
  const separation =
    plan?.separation ??
    lerp(t.separation.calm, t.separation.tight, d.tier) +
      rng.range(-t.separation.spread, t.separation.spread);
  const suns = addSuns(
    d,
    rng,
    plan ?? {
      separation,
      massRatio: rng.range(...t.massRatio),
      primaryRadius: rng.range(...t.primaryRadius),
    },
  );
  let chains: Chains | null = null;
  if (plan) addPlanets(d, rng, plan);
  else {
    // The rings of the lowest chain bodies may reach inside the stable zone, the bodies do not.
    const least = t.stableFrom * separation - TABLES.chain.ring[0];
    chains = castChains(d, rng, { least, cast: t.cast, classes: t.classes });
    if (!chains) return build(rng, p, FIXED);
  }
  // One of the suns meets a ship in the centre lane, the other keeps opposite.
  const [first, second] = rng.shuffle([...suns]);
  aimAtLane(d, rng, first!, 0, rng.chance(0.5) ? 1 : -1);
  aimPair(first!, second!);
  const budget = lootBudget(p);
  // The prize for threading the needle between the two suns.
  if (budget.boost) addPickup(d, 'boost', budget.boost, { body: -1, r: 0, angle0: 0, angVel: 0 });
  if (chains) chainPickups(rng, d, chains, budget);
  else sprinklePickups(rng, d, budget);
  return finish(d);
}

function addPlanets(d: Draft, rng: Rng, plan: Plan): void {
  plan.planets.forEach((w, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: w.class, radius: w.radius }),
      -1,
      circular(w.a, keplerBeta(0.2, 100, w.a), w.angle, d.dir),
    );
  });
  sizeToPar(d.bodies, gainTarget(d.p));
  aimFirstSwings(d, rng);
}

const CHECKS: CheckOptions = { idleShipLives: true };

export const binary: ArchetypeDef = {
  id: 'binary',
  // The centre lane threads the needle between two suns. It may hurt, but not kill.
  checks: CHECKS,
  generate: (rng, p) => build(rng, p),
  fallback: (p) =>
    chainFallback(
      p,
      CHECKS,
      (rng) => build(rng, p),
      () => {
        // The suns start differently each time, until the centre lane is survivable.
        let spec = build(makeRng(p.node.seed), p, FIXED);
        for (let i = 1; i < TUNING.fallbackTries && !idleShipLives(spec, 1, parEntryW(p), p); i++) {
          spec = build(makeRng(derive(p.node.seed, 'fallback', i)), p, FIXED);
        }
        return spec;
      },
    ),
};
