import type { Rng } from '@/contracts/core-api';
import type { BeltRock, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { cos, hypot, lerp, makeRng, sin, TAU, tanh } from '@/core';
import { type Cast, castBody } from './cast';
import { type ChainSlot, layChains } from './chains';
import { entryRapidities } from './checks';
import { addBody, anchorFor, createDraft, type Draft, finish, makeStar, TABLES } from './kit';
import {
  addBelt,
  betaAt,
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
import type { PlanetClass, Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

/** How the gas is arranged: orbits of the chains outside it, and in each gap from the outside in. */
interface Pattern {
  rim: 1 | 2;
  gaps: number[];
  weight: number;
}

const TUNING = {
  stage: [462, 510] as const,
  starRadius: [14, 20] as const,
  tempK: [4000, 5000] as const,
  mass: [0.6, 1.2] as const,
  activity: 0.95,
  patterns: [
    // Two narrow gaps: a hop across the gas at nearly every swing.
    { rim: 1, gaps: [1, 1], weight: 3 },
    // One wide gap, like the one that newborn giants swept clear in PDS 70.
    { rim: 1, gaps: [2], weight: 3 },
    // Open space outside, and the gas starts further in.
    { rim: 2, gaps: [1], weight: 2 },
    { rim: 2, gaps: [1, 1], weight: 2 },
  ] satisfies Pattern[],
  /**
   * Room for the gates' orbit and for each further one. Snug, because a swing can only dive so far: gas
   * and gaps any wider would leave the inner gaps out of reach.
   */
  gateDepth: 84,
  orbit: 47,
  /** Extra width of a gap at tier 0 and tier 1. */
  gapMargin: [6, 3] as const,
  /** Width of the outer rings of gas, which every hop between gaps goes through. */
  thin: [18, 30] as const,
  /** Width of the thick ring around the star, the scoop. What is left inside it is a hollow. */
  thick: [64, 95] as const,
  hollow: [6, 14] as const,
  /** Newborn worlds, still molten, and the pebbles they grow from. */
  inGap: {
    cast: { planet: 5, asteroid: 1 } satisfies Cast,
    classes: ['lava', 'lava', 'lava', 'rocky'] as const,
  },
  /** Beyond the first gas it is cold: ice, pebbles, and a giant that has just formed. */
  outside: {
    cast: { planet: 3, asteroid: 4, giant: 2, comet: 3 } satisfies Cast,
    classes: ['ice', 'rocky', 'desert'] as const,
  },
  /**
   * Drag per second at tier 0 and 1. The thick ring costs 0.04 to 0.08 of rapidity straight across, a
   * thin one about half of that, and staying in for half an orbit 0.25 or more.
   */
  drag: [0.038, 0.044] as const,
  /**
   * Extra planet speed per unit of rapidity that the whole disc costs straight across. A tour goes
   * through the gas four or five times, and at a slant.
   */
  tollShare: 3,
  /**
   * Gain of the chains without the toll, in units of par. More than elsewhere, because a beginner's few
   * swings are at the outer bodies, and what they give is partly lost on the way out through the gas.
   */
  gain: 3.1,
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
  /** Rocks drawn too close to a ship that coasts down an outer lane are drawn again, su. */
  laneClear: 30,
  rockDraws: 12,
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

/** Works from the rim to the star, because the gates of the chains are at the rim. */
function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const starRadius = rng.range(...t.starRadius);
  const pattern = pickPattern(rng);
  const hollow = anchorFor('dwarfStar', starRadius).ringRadius + rng.range(...t.hollow);
  // Depths below the rim first. The stage grows when they need more room than it has.
  let depth = t.gateDepth + TABLES.chain.gateRing + (pattern.rim - 1) * t.orbit;
  const thin = pattern.gaps.map((shells): Range => {
    const from = depth;
    const to = from + rng.range(...t.thin);
    depth = to + shells * t.orbit + lerp(...t.gapMargin, tier);
    return [from, to];
  });
  const stage = Math.max(rng.range(...t.stage), depth + t.thick[0] + hollow);
  const edge = stage - depth;
  const thick = Math.min(rng.range(...t.thick), edge - hollow);
  return {
    stage,
    starRadius,
    tempK: rng.range(...t.tempK),
    annuli: [
      { inner: edge - thick, outer: edge },
      ...thin.map(([from, to]) => ({ inner: stage - to, outer: stage - from })).reverse(),
    ],
  };
}

function pickPattern(rng: Rng): Pattern {
  const { patterns } = TUNING;
  let left = rng.float() * patterns.reduce((sum, q) => sum + q.weight, 0);
  for (const pattern of patterns) {
    left -= pattern.weight;
    if (left < 0) return pattern;
  }
  return patterns[0]!;
}

/** Molten worlds in the gaps, cold ones beyond the gas. */
function newborn(d: Draft, rng: Rng, slot: ChainSlot, outermost: Annulus) {
  const { inGap, outside } = TUNING;
  const { cast, classes }: { cast: Cast; classes: readonly PlanetClass[] } =
    slot.a < outermost.inner ? inGap : outside;
  return castBody(d, rng, slot, cast, classes);
}

/** How near a rock comes to ships that coast down an outer lane, where their radii meet, su. */
function laneRoom(d: Draft, rock: BeltRock, beta: number, rRef: number): number {
  const lane = TABLES.stage.laneOffset * d.radius;
  if (rock.r <= lane) return rock.r > lane - TUNING.laneClear ? 0 : Number.POSITIVE_INFINITY;
  const start = -Math.sqrt(d.radius * d.radius - lane * lane);
  const up = Math.sqrt(rock.r * rock.r - lane * lane);
  const turn = (d.dir * beta * C_SU * Math.sqrt(rRef / rock.r)) / rock.r;
  let least = Number.POSITIVE_INFINITY;
  for (const w of entryRapidities(d.p)) {
    for (const y of [-up, up]) {
      const angle = rock.angle0 + (turn * (y - start)) / (C_SU * tanh(w));
      const x = Math.abs(rock.r * cos(angle));
      least = Math.min(least, hypot(x - lane, rock.r * sin(angle) - y));
    }
  }
  return least;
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
  const k = lerp(...t.drag, tier);
  // Every hop between gaps pays the gas, so the planets have to offer that much more.
  const extra = (t.tollShare * k * l.annuli.reduce((sum, a) => sum + width(a), 0)) / C_SU;
  const gaps = l.annuli.map((a, i): Range => {
    const next = l.annuli[i + 1];
    return [a.outer, next ? next.inner : l.stage];
  });
  const chains = l.planets
    ? null
    : layChains(d, rng, {
        least: l.annuli[0]!.outer,
        bands: gaps,
        make: (slot) => newborn(d, rng, slot, l.annuli.at(-1)!),
        gain: t.gain + extra / parGain(p),
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1, extra);
  else if (!chains) return null;
  for (const annulus of l.annuli) d.fields.push({ kind: 'drag', body: star.id, ...annulus, k });
  const guide = d.bodies[1]!;

  const budget = lootBudget(p);
  const trails: HarvestArc[] = [];
  for (const annulus of l.annuli) {
    const r = middle(annulus);
    const beta = betaAt(r, guide);
    const draw = () =>
      rockRing(rng, {
        r,
        halfWidth: (t.rockSpread * width(annulus)) / 2,
        count: Math.round(lerp(...t.rocks, tier)),
        radius: t.rockRadius,
        jitter: t.rockJitter,
      });
    let rocks = draw();
    const missesLanes = (rock: BeltRock) => laneRoom(d, rock, beta, r) > t.laneClear;
    for (let i = 1; i < t.rockDraws && !rocks.every(missesLanes); i++) rocks = draw();
    rocks = rocks.filter(missesLanes);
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
