import type { Rng } from '@/contracts/core-api';
import type { SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, PI, TAU } from '@/core';
import { type Cast, castChains } from './cast';
import { addBody, anchorFor, createDraft, finish, makeStar, TABLES } from './kit';
import {
  addBelt,
  betaAt,
  dragFor,
  firstWithRoom,
  fixedPlanets,
  handArc,
  type PlanetPlan,
  parGain,
  parLoot,
  rockRing,
  spreadLoot,
} from './kit-g4';
import { addPickup, fillArcs, type HarvestArc, lootBudget } from './pickups';
import type { Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** The stage reaches this far beyond the gas, where the gates and the outer chain are. */
  room: [215, 260] as const,
  leastStage: 460,
  starRadius: [14, 20] as const,
  tempK: [4000, 5000] as const,
  mass: [0.6, 1.2] as const,
  activity: 0.95,
  /** Discs of three only come at higher tiers: their outer lanes run through the gas. */
  thirdAnnulus: { fromTier: 0.45, chance: 0.5 },
  width: [42, 54] as const,
  /** A gap holds one chain ring at its widest plus this, at tier 0 and tier 1. */
  gapMargin: [12, 5] as const,
  /** Width of the hollow around the star. */
  hollow: [6, 14] as const,
  /** Newborn worlds, still molten, and the pebbles they grow from. */
  cast: { planet: 5, asteroid: 5, giant: 1, comet: 1 } satisfies Cast,
  classes: ['lava', 'rocky', 'desert'] as const,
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
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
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
  const annuli: Annulus[] = [];
  let edge = anchorFor('dwarfStar', starRadius).ringRadius + rng.range(...t.hollow);
  for (let i = 0; i < count; i++) {
    if (i > 0) edge += 2 * TABLES.chain.ring[1] + lerp(...t.gapMargin, tier);
    const outer = edge + rng.range(...t.width);
    annuli.push({ inner: edge, outer });
    edge = outer;
  }
  return {
    stage: Math.max(t.leastStage + rng.range(0, 40), edge + rng.range(...t.room)),
    starRadius,
    tempK: rng.range(...t.tempK),
    annuli,
  };
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec | null {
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
  const costs = l.annuli.map((a) =>
    clamp((lerp(...t.drag.halfOrbit, tier) * width(a)) / (PI * middle(a)), ...t.drag.crossing),
  );
  // Every line pays the gas on its way in and out, so the planets have to offer that much more.
  const toll = 2 * costs.reduce((sum, cost) => sum + cost, 0);
  const extra = t.tollShare * toll;
  const gaps = l.annuli.map((a, i): Range => {
    const next = l.annuli[i + 1];
    return [a.outer, next ? next.inner : l.stage];
  });
  const chains = l.planets
    ? null
    : castChains(d, rng, {
        least: l.annuli[0]!.outer,
        bands: gaps,
        cast: t.cast,
        classes: t.classes,
        gain: TABLES.chain.gain + extra / parGain(p),
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1, extra);
  else if (!chains) return null;
  l.annuli.forEach((annulus, i) => {
    const k = dragFor(costs[i]!, width(annulus));
    d.fields.push({ kind: 'drag', body: star.id, ...annulus, k });
  });
  const guide = d.bodies[1]!;

  const budget = lootBudget(p);
  const trails: HarvestArc[] = [];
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
    trails.push(handArc(d, star, { r, weight: 1, from, span, count, angVel: (beta * C_SU) / r }));
  }
  fillArcs(d, trails, { fuel: parLoot(budget, 'fuel') }, () => ['fuel']);
  for (const { beyond } of trails) {
    const snacks = (t.chainSnacks * parLoot(budget, 'snacks')) / trails.length;
    addPickup(d, 'snacks', snacks, beyond);
  }
  spreadLoot(rng, d, chains, budget, []);
  return finish(d);
}

const fallback = (p: GenParams): SystemSpec => build(makeRng(p.node.seed), p, FALLBACK)!;

/**
 * Rings of gas with clear lanes between them. The gas fills the tank and drags the ship down, so the
 * fast line runs through the gaps, where the newborn planets are.
 */
export const protoDisk: ArchetypeDef = {
  id: 'protoDisk',
  generate: (rng, p) => firstWithRoom(() => build(rng, p, roll(rng, p))) ?? fallback(p),
  fallback,
};
