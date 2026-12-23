import type { Rng } from '@/contracts/core-api';
import type { FlareEvent, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import type { Chains } from './chains';
import { passBeside } from './chains';
import { type CheckOptions, chainFallback } from './checks';
import {
  addBody,
  aimFirstSwings,
  circular,
  classForOrbit,
  createDraft,
  type Draft,
  finish,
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

/** TRAPPIST-1 style: small worlds packed around a dim star that flares. */
const TUNING = {
  stageRadius: { calm: 480, tight: 455, spread: 22 },
  starGap: 4,
  /** Small rocky worlds, a few of them icy. */
  cast: { planet: 7, asteroid: 2, comet: 1 } satisfies Cast,
  activity: [0.7, 1] as const,
  flare: {
    /** Seconds between flares at tier 0 and tier 1, with some spread. */
    every: [9, 7] as const,
    spread: 1,
    /** Flares keep coming for this long. The slowest crossing takes about a minute. */
    lastSeconds: 150,
    first: 4,
    warn: 1.5,
    halfWidth: [0.3, 0.45] as const,
    speed: 75,
    thickness: 6,
    /** Share of the outer lanes' offset that flares can reach, so those lanes are out of danger. */
    reach: 0.9,
  },
};

interface Plan {
  radius: number;
  star: number;
  dir: 1 | -1;
  radii: number[];
  orbits: number[];
  angles: number[];
}

/** Every planet stays inside the outer lanes. */
const FIXED: Plan = {
  radius: 430,
  star: 0.5,
  dir: 1,
  radii: [2.2, 2.8, 2.5],
  orbits: [56, 114, 174],
  angles: [0.4, 3.4, 5.6],
};

function flares(rng: Rng, tier: number, range: number): FlareEvent[] {
  const f = TUNING.flare;
  const events: FlareEvent[] = [];
  for (let t0 = f.first + rng.range(0, f.spread); t0 < f.lastSeconds; ) {
    events.push({
      t0,
      warn: f.warn,
      angle: rng.range(0, TAU),
      halfWidth: rng.range(...f.halfWidth),
      speed: f.speed,
      range,
      thickness: f.thickness,
    });
    t0 += lerp(...f.every, tier) + rng.range(-f.spread, f.spread);
  }
  return events;
}

/** With a plan it builds that layout, without one it draws chains of swings. */
function build(rng: Rng, p: GenParams, plan?: Plan): SystemSpec {
  const t = TABLES.star.redDwarf;
  const { stageRadius: s } = TUNING;
  const size = plan?.star ?? rng.float();
  const d = createDraft(rng, p, 'redDwarf', {
    radius: plan?.radius ?? lerp(s.calm, s.tight, p.node.tier) + rng.range(-s.spread, s.spread),
    dir: plan?.dir,
  });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, size),
      tempK: lerp(...t.tempK, size),
      mass: lerp(...t.mass, size),
      activity: rng.range(...TUNING.activity),
    }),
  );
  let chains: Chains | null = null;
  if (plan) addPlanets(d, rng, plan, star.radius);
  else {
    const least = star.anchor!.ringRadius + TUNING.starGap;
    chains = castChains(d, rng, { least, cast: TUNING.cast });
    if (!chains) return build(rng, p, FIXED);
  }
  const range = TUNING.flare.reach * TABLES.stage.laneOffset * d.radius;
  d.hazards.push({
    kind: 'flare',
    body: star.id,
    damage: 1,
    events: flares(rng.fork('flares'), d.tier, range),
  });
  if (chains) chainPickups(rng, d, chains, lootBudget(p));
  else sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

function addPlanets(d: Draft, rng: Rng, plan: Plan, starRadius: number): void {
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i),
      class: classForOrbit(rng, a, starRadius),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, circular(a, keplerBeta(0.2, 50, a), plan.angles[i]!, d.dir));
  });
  passBeside(d);
  sizeToPar(d.bodies, gainTarget(d.p));
  aimFirstSwings(d, rng);
}

const CHECKS: CheckOptions = { idleShipLives: true };

export const redDwarf: ArchetypeDef = {
  id: 'redDwarf',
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
