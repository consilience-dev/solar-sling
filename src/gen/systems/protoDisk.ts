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
  aimLanes,
  betaAt,
  dragFor,
  handArc,
  type PlanetPlan,
  parLoot,
  planetRing,
  rockRing,
  rollPlanetRadius,
  safeOffset,
} from './kit-g4';
import { addPickup, fillArcs, type HarvestArc, lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stage: [420, 700] as const,
  /** Least clear space between the disc, or the last planet, and the rim. */
  margin: 60,
  starRadius: [14, 20] as const,
  tempK: [4000, 5000] as const,
  mass: [0.6, 1.2] as const,
  activity: 0.95,
  /** Discs of three only come at higher tiers: their outer lanes run through the gas. */
  thirdAnnulus: { fromTier: 0.45, chance: 0.5 },
  /** Annulus width in a disc of two and in a disc of three. */
  width: { two: [50, 62] as const, three: [50, 70] as const },
  /** A gap is as wide as the anchor ring inside it plus this, at tier 0 and tier 1. */
  gapMargin: [14, 4] as const,
  /** Width of the hollow around the star when no planet lives there. */
  hollow: [16, 26] as const,
  /** Chance of a third planet, in the hollow around the star of a disc of three. */
  hollowPlanetChance: 0.5,
  drag: {
    /** Rapidity lost over half an orbit inside, at tier 0 and tier 1. */
    halfOrbit: [0.26, 0.36] as const,
    /** Limits on what a straight crossing costs. */
    crossing: [0.04, 0.08] as const,
  },
  /** Extra planet speed per unit of rapidity that crossing the whole disc costs. */
  tollShare: 2.4,
  scoopRate: 5,
  /** A chain of fuel drifting inside each thinner ring of gas: pieces, and su between them. */
  chain: { pieces: [6, 9] as const, step: 10 },
  /** Share of the snacks at the end of those chains, among the rocks. */
  chainSnacks: 0.5,
  /** Rocks per annulus at tier 0 and tier 1. */
  rocks: [1, 4] as const,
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

/** Everything stays inside the outer lanes at 0.45 R = 284 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 632,
  starRadius: 16,
  tempK: 4400,
  annuli: [
    { inner: 96, outer: 140 },
    { inner: 200, outer: 244 },
  ],
  planets: [
    { class: 'lava', radius: 2.8, a: 66, angle: 2.7 },
    { class: 'rocky', radius: 3.2, a: 170, angle: -0.6 },
    { class: 'ice', radius: 3, a: 274, angle: 3.4 },
  ],
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const starRadius = rng.range(...t.starRadius);
  const count = tier > t.thirdAnnulus.fromTier && rng.chance(t.thirdAnnulus.chance) ? 3 : 2;
  const hollowHost = count === 3 && rng.chance(t.hollowPlanetChance);

  const widths = count === 3 ? t.width.three : t.width.two;

  const annuli: Annulus[] = [];
  const planets: PlanetPlan[] = [];
  let edge = anchorFor('dwarfStar', starRadius).ringRadius;
  const gap = (classes: readonly PlanetPlan['class'][]) => {
    const cls = rng.pick(classes);
    const radius = rollPlanetRadius(rng, cls);
    const half = planetRing(radius) + lerp(...t.gapMargin, tier) / 2;
    planets.push({ class: cls, radius, a: edge + half, angle: rng.range(0, TAU) });
    edge += 2 * half;
  };
  if (hollowHost) gap(['lava', 'rocky']);
  else edge += rng.range(...t.hollow);
  for (let i = 0; i < count; i++) {
    const outer = edge + rng.range(widths[0], widths[1]);
    annuli.push({ inner: edge, outer });
    edge = outer;
    if (i < count - 1) gap(i === 0 ? ['rocky', 'lava'] : ['gasGiant', 'iceGiant', 'rocky']);
  }
  // A line through the gas is slow. In a disc of two, the outer lanes meet a planet just outside it.
  if (count === 2) gap(['ice', 'iceGiant', 'gasGiant']);
  const last = planets.at(-1)!;
  const lane = last.a + safeOffset(rng, last.radius);
  const wanted = Math.max(edge + t.margin, lane / TABLES.stage.laneOffset);
  return {
    stage: clamp(wanted, t.stage[0] + rng.range(0, 40), t.stage[1]),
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
  const costs = l.annuli.map((a) =>
    clamp((lerp(...t.drag.halfOrbit, tier) * width(a)) / (PI * middle(a)), ...t.drag.crossing),
  );
  // Every line pays the gas on its way in and out, so the planets have to offer that much more.
  const toll = 2 * costs.reduce((sum, cost) => sum + cost, 0);
  sizeToPar(d.bodies, gainTarget(p) + t.tollShare * toll);
  l.annuli.forEach((annulus, i) => {
    const k = dragFor(costs[i]!, width(annulus));
    d.fields.push({ kind: 'drag', body: star.id, ...annulus, k });
  });
  aimLanes(d, rng);
  const guide = d.bodies[1]!;

  const budget = lootBudget(p);
  const chains: HarvestArc[] = [];
  for (const annulus of l.annuli) {
    const r = middle(annulus);
    const beta = betaAt(r, guide);
    const rocks = rockRing(rng, {
      r,
      halfWidth: (t.rockSpread * width(annulus)) / 2,
      count: Math.round(lerp(...t.rocks, tier)),
      radius: t.rockRadius,
      jitter: t.rockJitter,
    });
    addBelt(d, star, r, beta, rocks);
    // The widest ring is the scoop.
    if (annulus === widest) continue;
    const count = rng.int(...t.chain.pieces);
    const span = (t.chain.step * (count - 1)) / r;
    const from = rng.range(0, TAU);
    chains.push(handArc(d, star, { r, weight: 1, from, span, count, angVel: (beta * C_SU) / r }));
  }
  fillArcs(d, chains, { fuel: parLoot(budget, 'fuel') }, () => ['fuel']);
  for (const { beyond } of chains) {
    const snacks = (t.chainSnacks * parLoot(budget, 'snacks')) / chains.length;
    addPickup(d, 'snacks', snacks, beyond);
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
