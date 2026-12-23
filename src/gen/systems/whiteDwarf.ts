import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, TAU } from '@/core';
import { type Cast, castChains } from './cast';
import {
  addBody,
  addPair,
  createDraft,
  type Draft,
  finish,
  keplerBeta,
  makeCompact,
  makeStar,
  starName,
  TABLES,
} from './kit';
import {
  addBelt,
  BESIDE_PAIR,
  firstWithRoom,
  fixedPlanets,
  gainBeside,
  handArc,
  type PlanetPlan,
  pairSpeed,
  parLoot,
  rockRing,
  spreadLoot,
} from './kit-g4';
import { addPickup, fillArcs, type Loot, lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stage: [440, 510] as const,
  tempK: [8000, 25000] as const,
  mass: 0.6,
  rubble: {
    /** Three thin rings of rock. The lanes between them are clear for a tether held at that radius. */
    rings: [10.2, 16, 21.5] as const,
    halfWidth: 0.3,
    rockRadius: [0.8, 1.2] as const,
    /** Rocks per ring, inside out, at tier 0 and tier 1. */
    calm: [2, 3, 4] as const,
    dense: [3, 5, 7] as const,
    jitter: 0.3,
    /** Rock speed at the middle ring, at tier 0 and tier 1. */
    beta: [0.1, 0.16] as const,
  },
  /**
   * Arcs of scrap in the two clear lanes, moving with the rocks: distance, worth, length in rad. A
   * snack pod ends the inner one. Shares are of the stage's total.
   */
  harvest: {
    lanes: [13.1, 18.75] as const,
    weight: [1, 0.65] as const,
    span: 2.4,
    pieces: 6,
    scrap: 0.6,
    snacks: 0.6,
  },
  /** Clear space between the rings in the middle and the lowest chain body's. */
  gap: 4,
  /** What the dying star left behind: more rubble than worlds. */
  cast: { asteroid: 5, planet: 3, comet: 2, wreck: 2 } satisfies Cast,
  classes: ['rocky', 'lava', 'desert', 'ice'] as const,
  beta1: 0.25,
  companion: {
    chance: 0.35,
    separation: [60, 110] as const,
    radius: [9, 24] as const,
    ringGap: 3,
    /** Mass of the companion over the dwarf's: the more, the wider and faster the dwarf swings. */
    massRatio: [1.4, 2.4] as const,
    /** What the dwarf carries, in units of par: it is the prize. And the speed it never passes. */
    share: 0.8,
    maxDwarfBeta: 0.45,
    tempK: [3000, 6800] as const,
    mass: [0.3, 1.3] as const,
  },
};

interface Layout {
  stage: number;
  tempK: number;
  companion: { radius: number; separation: number; massRatio: number; angle: number } | null;
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 207 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 460,
  tempK: 14000,
  companion: null,
  planets: [
    { class: 'rocky', radius: 3, a: 85, angle: 2.7 },
    { class: 'desert', radius: 3.2, a: 196, angle: -0.5 },
  ],
  dir: 1,
};

function roll(rng: Rng, _p: GenParams): Layout {
  const t = TUNING;
  const c = t.companion;
  const stage = rng.range(...t.stage);
  let companion: Layout['companion'] = null;
  if (rng.chance(c.chance)) {
    const separation = rng.range(...c.separation);
    const perRadius = TABLES.anchor.dwarfStar.ringPerRadius;
    const widest = clamp(
      (separation - TABLES.anchor.whiteDwarf.ringFloor - c.ringGap) / perRadius,
      ...c.radius,
    );
    const radius = rng.range(c.radius[0], widest);
    const massRatio = rng.range(...c.massRatio);
    companion = { radius, separation, massRatio, angle: rng.range(0, TAU) };
  }
  return {
    stage,
    tempK: rng.range(...t.tempK),
    companion,
  };
}

function addRubble(d: Draft, rng: Rng, dwarf: BodySpec, budget: Loot): void {
  const { rubble, harvest } = TUNING;
  const middle = rubble.rings[1];
  const beta = lerp(...rubble.beta, d.tier);
  const rocks = rubble.rings.flatMap((r, i) =>
    rockRing(rng, {
      r,
      halfWidth: rubble.halfWidth,
      count: Math.round(lerp(rubble.calm[i]!, rubble.dense[i]!, d.tier)),
      radius: rubble.rockRadius,
      jitter: rubble.jitter,
    }),
  );
  addBelt(d, dwarf, middle, beta, rocks);
  const arcs = harvest.lanes.map((r, i) =>
    handArc(d, dwarf, {
      r,
      weight: harvest.weight[i]!,
      from: rng.range(0, TAU),
      span: harvest.span,
      count: harvest.pieces,
      angVel: (keplerBeta(beta, middle, r) * C_SU) / r,
    }),
  );
  fillArcs(d, arcs, { scrap: harvest.scrap * parLoot(budget, 'scrap') }, () => ['scrap']);
  addPickup(d, 'snacks', harvest.snacks * parLoot(budget, 'snacks'), arcs[0]!.beyond);
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec | null {
  const t = TUNING;
  const c = t.companion;
  const d = createDraft(rng, p, 'whiteDwarf', { radius: l.stage, dir: l.dir });
  const name = l.companion ? starName(d.name, 1) : d.name;
  const loose = makeCompact(rng, 'whiteDwarf', { name, mass: t.mass, tempK: l.tempK });
  let dwarf: BodySpec;
  if (l.companion) {
    const { radius, separation, massRatio, angle } = l.companion;
    const size = (radius - c.radius[0]) / (c.radius[1] - c.radius[0]);
    const star = makeStar(rng, {
      name: starName(d.name, 0),
      radius,
      tempK: lerp(...c.tempK, size),
      mass: lerp(...c.mass, size),
    });
    const pair = addPair(d, loose, star, {
      separation,
      massRatio,
      relBeta: pairSpeed(p, c.share, massRatio, c.maxDwarfBeta),
      angle,
    });
    dwarf = pair[0];
  } else {
    dwarf = addBody(d, loose);
  }
  const middle = [...d.bodies];
  const chains = l.planets
    ? null
    : castChains(d, rng, {
        least: t.gap + Math.max(...middle.map((b) => (b.orbit?.a ?? 0) + b.anchor!.ringRadius)),
        cast: t.cast,
        classes: t.classes,
        gain: gainBeside(p, middle),
        ...(middle.length > 1 ? BESIDE_PAIR : {}),
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1);
  else if (!chains) return null;
  const budget = lootBudget(p);
  addRubble(d, rng, dwarf, budget);
  spreadLoot(rng, d, chains, budget, [dwarf]);
  return finish(d);
}

const fallback = (p: GenParams): SystemSpec => build(makeRng(p.node.seed), p, FALLBACK)!;

/**
 * The tightest, quickest swing in the galaxy around a star the size of a planet, with rings of rubble
 * in the way. When the dwarf has a companion it moves fast, and then the dwarf itself is the prize.
 */
export const whiteDwarf: ArchetypeDef = {
  id: 'whiteDwarf',
  generate: (rng, p) => firstWithRoom(() => build(rng, p, roll(rng, p))) ?? fallback(p),
  fallback,
};
