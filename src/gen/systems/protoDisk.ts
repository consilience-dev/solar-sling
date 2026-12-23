import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, PI, TAU } from '@/core';
import {
  addBody,
  anchorFor,
  createDraft,
  finish,
  gainTarget,
  keplerBeta,
  makeStar,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  addBelt,
  addPlanet,
  betaAt,
  dragFor,
  type PlanetPlan,
  parLoot,
  planetRing,
  rockRing,
  rollPlanetRadius,
} from './kit-g4';
import { addPickup, lootBudget, sprinklePickups } from './pickups';
import { aimFirstSwings } from './sunlike';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** Clear space between the disc, or the last planet, and the rim. */
  margin: [150, 210] as const,
  maxStage: 690,
  starRadius: [14, 20] as const,
  tempK: [4000, 5000] as const,
  mass: [0.6, 1.2] as const,
  activity: 0.95,
  annuli: [2, 3] as const,
  width: [44, 80] as const,
  /** A gap is as wide as the anchor ring inside it plus this, at tier 0 and tier 1. */
  gapMargin: [18, 6] as const,
  /** Width of the hollow around the star when no planet lives there. */
  hollow: [16, 26] as const,
  extraPlanetChance: 0.5,
  drag: {
    /** Rapidity lost over half an orbit inside, at tier 0 and tier 1. */
    halfOrbit: [0.26, 0.36] as const,
    /** Limits on what a straight crossing costs. */
    crossing: [0.04, 0.08] as const,
  },
  scoopRate: 5,
  fuelPieces: [3, 5] as const,
  /** Rocks per annulus at tier 0 and tier 1. */
  rocks: [2, 7] as const,
  rockRadius: [1, 1.9] as const,
  /** Rocks keep this share of the annulus's half-width. */
  rockSpread: 0.75,
  rockJitter: 0.45,
  beta1: 0.2,
};

interface Annulus {
  inner: number;
  outer: number;
}
interface Layout {
  stage: number;
  starRadius: number;
  tempK: number;
  annuli: Annulus[];
  planets: PlanetPlan[];
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 256 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 570,
  starRadius: 16,
  tempK: 4400,
  annuli: [
    { inner: 78, outer: 122 },
    { inner: 170, outer: 240 },
  ],
  planets: [
    { class: 'lava', radius: 2.8, a: 57, angle: 2.7 },
    { class: 'rocky', radius: 3.2, a: 146, angle: -0.6 },
  ],
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const starRadius = rng.range(...t.starRadius);
  const count = rng.int(...t.annuli);
  const extra = rng.chance(t.extraPlanetChance);
  // Two annuli leave one gap, so the hollow always has a planet. Three leave two.
  const hollowHost = count === 2 || extra;
  const outsideHost = count === 2 && extra;

  const annuli: Annulus[] = [];
  const planets: PlanetPlan[] = [];
  let edge = anchorFor('dwarfStar', starRadius).ringRadius;
  const gap = (classes: readonly PlanetPlan['class'][]) => {
    const cls = rng.pick(classes);
    const radius = rollPlanetRadius(rng, cls);
    const half = planetRing(cls, radius) + lerp(...t.gapMargin, tier) / 2;
    planets.push({ class: cls, radius, a: edge + half, angle: rng.range(0, TAU) });
    edge += 2 * half;
  };
  if (hollowHost) gap(['lava', 'rocky']);
  else edge += rng.range(...t.hollow);
  for (let i = 0; i < count; i++) {
    const outer = edge + rng.range(...t.width);
    annuli.push({ inner: edge, outer });
    edge = outer;
    if (i < count - 1) gap(i === 0 ? ['rocky', 'lava'] : ['gasGiant', 'iceGiant', 'rocky']);
  }
  if (outsideHost) gap(['ice', 'iceGiant', 'gasGiant']);
  return {
    stage: Math.min(t.maxStage, edge + rng.range(...t.margin)),
    starRadius,
    tempK: rng.range(...t.tempK),
    annuli,
    planets,
  };
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec {
  const t = TUNING;
  const { tier } = p.node;
  const width = (a: Annulus) => a.outer - a.inner;
  const middle = (a: Annulus) => (a.inner + a.outer) / 2;
  const widest = l.annuli.reduce((best, a) => (width(a) > width(best) ? a : best));

  const d = createDraft(rng, p, 'protoDisk', { radius: l.stage, dir: l.dir });
  const star = addBody(d, {
    ...makeStar(rng, {
      name: d.name,
      radius: l.starRadius,
      tempK: l.tempK,
      mass: rng.range(...t.mass),
      activity: t.activity,
    }),
    scoop: { ...widest, resource: 'fuel', rate: t.scoopRate },
  });
  l.planets.forEach((plan, i) => {
    const beta = keplerBeta(t.beta1, l.planets[0]!.a, plan.a);
    addPlanet(d, rng, plan, planetName(d.name, i), beta);
  });
  sizeToPar(d.bodies, gainTarget(p));
  if (l !== FALLBACK) aimFirstSwings(d, rng, p);
  const guide = d.bodies[1]!;

  const budget = lootBudget(p);
  const fuelled = l.annuli.filter((a) => a !== widest);
  for (const annulus of l.annuli) {
    const { inner, outer } = annulus;
    const r = middle(annulus);
    const cost = clamp(
      (lerp(...t.drag.halfOrbit, tier) * width(annulus)) / (PI * r),
      ...t.drag.crossing,
    );
    d.fields.push({ kind: 'drag', body: star.id, inner, outer, k: dragFor(cost, width(annulus)) });

    const beta = betaAt(r, guide);
    const rocks = rockRing(rng, {
      r,
      halfWidth: (t.rockSpread * width(annulus)) / 2,
      count: Math.round(lerp(...t.rocks, tier)),
      radius: t.rockRadius,
      jitter: t.rockJitter,
    });
    addBelt(d, star, r, beta, rocks);

    const fuel = parLoot(budget, 'fuel') / fuelled.length;
    if (annulus === widest || fuel <= 0) continue;
    const pieces = rng.int(...t.fuelPieces);
    const first = rng.range(0, TAU);
    for (let i = 0; i < pieces; i++) {
      addPickup(d, 'fuel', fuel / pieces, {
        body: star.id,
        r,
        angle0: first + (TAU * i) / pieces,
        angVel: (d.dir * beta * C_SU) / r,
      });
    }
  }
  sprinklePickups(rng, d, budget);
  return finish(d);
}

/**
 * Rings of gas with clear lanes between them. The gas fills the tank and drags the ship down, so the
 * fast line runs through the gaps, where the newborn planets are.
 */
export const protoDisk: ArchetypeDef = {
  id: 'protoDisk',
  generate: (rng, p) => build(rng, p, roll(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FALLBACK),
};
