import type { Rng } from '@/contracts/core-api';
import type { FlareEvent, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  aimFirstSwings,
  anchorFor,
  circular,
  classForOrbit,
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

/** TRAPPIST-1 style: small worlds packed around a dim star that flares. */
const TUNING = {
  stageRadius: 540,
  planets: [5, 7] as const,
  planetRadius: [2, 3] as const,
  minGap: [6, 3] as const,
  spread: [0.5, 0.25] as const,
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
  /** Set only when the layout depends on it. */
  dir?: 1 | -1;
  radii: number[];
  orbits: number[];
  angles: number[];
}

function drawPlan(rng: Rng, p: GenParams): Plan {
  const { tier } = p.node;
  const t = TUNING;
  const star = rng.float();
  const radii = Array.from({ length: rng.int(...t.planets) }, () => rng.range(...t.planetRadius));
  const starRadius = lerp(...TABLES.star.redDwarf.radius, star);
  const orbits = placeOrbits(rng, {
    inner: anchorFor('dwarfStar', starRadius).ringRadius,
    outer: t.stageRadius - TABLES.stage.rimMargin,
    count: radii.length,
    minGap: lerp(...t.minGap, tier),
    spread: lerp(...t.spread, tier),
    rings: radii.map((r) => anchorFor('planet', r).ringRadius),
  });
  return {
    radius: t.stageRadius,
    star,
    radii,
    orbits,
    angles: orbits.map(() => rng.range(0, TAU)),
  };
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

function build(rng: Rng, p: GenParams, plan: Plan): SystemSpec {
  const t = TABLES.star.redDwarf;
  const d = createDraft(rng, p, 'redDwarf', { radius: plan.radius, dir: plan.dir });
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, plan.star),
      tempK: lerp(...t.tempK, plan.star),
      mass: lerp(...t.mass, plan.star),
      activity: rng.range(...TUNING.activity),
    }),
  );
  plan.orbits.forEach((a, i) => {
    const planet = makePlanet(rng, {
      name: planetName(d.name, i),
      class: classForOrbit(rng, a, star.radius),
      radius: plan.radii[i]!,
    });
    addBody(d, planet, -1, circular(a, keplerBeta(0.2, 50, a), plan.angles[i]!, d.dir));
  });
  // The fixed layout relies on where its lanes are.
  if (plan !== FIXED) fitStage(d, rng);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  const range = TUNING.flare.reach * TABLES.stage.laneOffset * d.radius;
  d.hazards.push({
    kind: 'flare',
    body: star.id,
    damage: 1,
    events: flares(rng.fork('flares'), d.tier, range),
  });
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const redDwarf: ArchetypeDef = {
  id: 'redDwarf',
  generate: (rng, p) => build(rng, p, drawPlan(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FIXED),
};
