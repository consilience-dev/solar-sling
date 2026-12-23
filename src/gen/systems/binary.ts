import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  addPair,
  aimAtLane,
  aimFirstSwings,
  aimPair,
  anchorFor,
  circular,
  createDraft,
  type Draft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  placeOrbits,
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
  stageRadius: [560, 700] as const,
  massRatio: [0.5, 1] as const,
  /** Separation at tier 0 and tier 1: harder pairs are tighter. */
  separation: { calm: 135, tight: 100, spread: 10 },
  starGap: [10, 5] as const,
  primaryRadius: [15, 22] as const,
  /** Stellar radius goes about as mass, temperature more gently. */
  tempK: { base: 3300, perRadius: 145 },
  planets: [2, 4] as const,
  /** Circumbinary orbits are only stable well outside the pair. */
  stableFrom: 2.5,
  minGap: [10, 6] as const,
  spread: [0.7, 0.4] as const,
  giantChance: 0.35,
};

interface Plan {
  radius: number;
  /** Set only when the layout depends on it. */
  dir?: 1 | -1;
  separation: number;
  massRatio: number;
  primaryRadius: number;
  planets: { class: PlanetClass; radius: number; a: number; angle: number }[];
}

function drawPlan(rng: Rng, p: GenParams): Plan {
  const { tier } = p.node;
  const t = TUNING;
  const radius = rng.range(...t.stageRadius);
  const s = t.separation;
  const separation = lerp(s.calm, s.tight, tier) + rng.range(-s.spread, s.spread);
  const worlds = Array.from({ length: rng.int(...t.planets) }, () => {
    const giant = rng.chance(t.giantChance);
    const cls: PlanetClass = giant
      ? rng.pick(['gasGiant', 'iceGiant'] as const)
      : rng.pick(['terran', 'desert', 'rocky', 'ocean', 'ice'] as const);
    const size = giant ? TABLES.planet.giantRadius : TABLES.planet.rockyRadius;
    return { class: cls, radius: rng.range(...size) };
  });
  const rings = worlds.map((w) => anchorFor('planet', w.radius).ringRadius);
  const minGap = lerp(...t.minGap, tier);
  const orbits = placeOrbits(rng, {
    inner: t.stableFrom * separation - rings[0]! - minGap,
    outer: radius - TABLES.stage.rimMargin,
    count: worlds.length,
    minGap,
    spread: lerp(...t.spread, tier),
    rings,
  });
  return {
    radius,
    separation,
    massRatio: rng.range(...t.massRatio),
    primaryRadius: rng.range(...t.primaryRadius),
    planets: orbits.map((a, i) => ({ ...worlds[i]!, a, angle: rng.range(0, TAU) })),
  };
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
function addSuns(d: Draft, rng: Rng, plan: Plan): [BodySpec, BodySpec] {
  const { separation, massRatio } = plan;
  const { ringPerRadius } = TABLES.anchor.dwarfStar;
  const room = (separation - lerp(...TUNING.starGap, d.tier)) / ringPerRadius;
  const shrink = Math.min(1, room / (plan.primaryRadius * (1 + massRatio)));
  const [a, b] = [1, massRatio].map((mass, i) => {
    const radius = plan.primaryRadius * mass * shrink;
    const tempK = TUNING.tempK.base + TUNING.tempK.perRadius * radius;
    return makeStar(rng, { name: starName(d.name, i), radius, tempK, mass });
  });
  const relBeta = keplerBeta(0.2, 100, separation);
  return addPair(d, a!, b!, { separation, massRatio, relBeta, angle: 0 });
}

function build(rng: Rng, p: GenParams, plan: Plan): SystemSpec {
  const d = createDraft(rng, p, 'binary', { radius: plan.radius, dir: plan.dir });
  const suns = addSuns(d, rng, plan);
  plan.planets.forEach((w, i) => {
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: w.class, radius: w.radius }),
      -1,
      circular(w.a, keplerBeta(0.2, 100, w.a), w.angle, d.dir),
    );
  });
  // The fixed layout relies on its wide lanes.
  if (plan !== FIXED) fitStage(d, rng);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  // One of the suns meets a ship in the centre lane, the other keeps opposite.
  const [first, second] = rng.shuffle([...suns]);
  aimAtLane(d, rng, first!, 0, rng.chance(0.5) ? 1 : -1);
  aimPair(first!, second!);
  const budget = lootBudget(p);
  // The prize for threading the needle between the two suns.
  if (budget.boost) addPickup(d, 'boost', budget.boost, { body: -1, r: 0, angle0: 0, angVel: 0 });
  sprinklePickups(rng, d, budget);
  return finish(d);
}

export const binary: ArchetypeDef = {
  id: 'binary',
  generate: (rng, p) => build(rng, p, drawPlan(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FIXED),
};
