/**
 * A crowded star cluster: pinball. Every peg is a star. Small stars form the chains of the shared kit
 * and all turn one way. In the middle whirls a core that runs against them:
 *
 * - quad: two tight pairs around each other, like Castor. The pairs circle against the chains, the
 *   stars of each pair with them, so one side of a pair is always fast and the other nearly at rest.
 * - giants: one pair of big hot stars, often with two small ones on a circle around it, all against
 *   the chains.
 *
 * So a ship that comes down the inner chain has to turn the other way to gain anything from the core.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { atanh, lerp, makeRng, PI, TAU, tanh } from '@/core';
import { chainPickups } from './cast';
import { type ChainSlot, layChains } from './chains';
import {
  addBody,
  addPair,
  aimBody,
  aimPair,
  circular,
  createDraft,
  type Draft,
  entryLanes,
  finish,
  gainTarget,
  keplerBeta,
  type LooseBody,
  laneTime,
  makeBarycentre,
  makeStar,
  parTime,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import { maxBeta, radialExtent } from './rails';
import type { Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** At tier 0 and tier 1, with some spread: high tiers are tighter. */
  stageRadius: { calm: 480, tight: 440, spread: 15 },
  /** Bouncing off one star is easily followed by another, so each costs half the usual. */
  damage: 1,
  /**
   * Stars of the chains. The radius is a share of the anchor ring, small enough that the outer part of
   * the ring is cool: reeling in is what brings the heat.
   */
  chainStar: {
    share: [0.27, 0.36] as Range,
    /** Heat per second, as a share of a lone star's: a chain means many holds in a row. */
    heat: 0.7,
  },
  /** Temperature in K and mass, with how often each turns up. Clusters are mostly red. */
  classes: [
    { weight: 4, tempK: [2700, 3700], mass: 0.4 },
    { weight: 3, tempK: [3900, 6200], mass: 1 },
    { weight: 2, tempK: [6500, 9800], mass: 2 },
    { weight: 1.5, tempK: [12000, 26000], mass: 6 },
  ] as const,
  /** Bodies per chain: with the three gates 14 at most, whatever the size of the core. */
  chains: {
    aroundTwo: { outer: [4, 5] as Range, inner: [3, 4] as Range },
    aroundFour: { outer: [4, 4] as Range, inner: [3, 3] as Range },
    /** Clear space around the core, su. */
    gap: 3,
    /** Rapidity of all stars together, the core included, in units of par. */
    gain: 2.4,
  },
  core: {
    quadChance: 0.45,
    /** Chance that small stars circle the giants. */
    runnerChance: 0.6,
    /** Rapidity of each motion in units of par. In a quad a star has two of them. */
    gain: { pair: 0.16, buoy: 0.1, giant: 0.26, runner: 0.2 },
    /** Anchor rings of the small stars. */
    ring: [20, 22] as Range,
    /** Separation of a pair as a multiple of its two rings side by side. */
    separation: [1.03, 1.1] as Range,
    /** Space between the reach of one part of the core and the next, su. */
    gap: 3,
    giant: { radius: [13, 16] as Range, tempK: [11000, 26000] as Range, mass: 8 },
    /** The core leaves the centre lane open for a ship at par, within this many rad. */
    jitter: 0.25,
    runnerJitter: 0.5,
  },
  /** Boost scoop on the hottest stars, in stellar radii. It lies inside the heat. */
  scoop: { stars: 2, inner: 1.3, outer: 1.95, rate: 0.12 },
  /** Whole layouts tried before the fixed one is used. */
  layouts: 6,
  /**
   * Separate rings on circles between the two outer lanes, so those are always safe. The ring of the
   * outermost star crosses the port lane, the star itself never does.
   */
  fallback: {
    radius: 640,
    starRadius: 9.8,
    beta1: 0.1,
    orbits: [24, 69, 205, 267.5] as const,
    // A red dwarf's heat ends short of its ring, so the outermost star leaves the lane cool.
    tempK: [8800, 14000, 5600, 3100] as const,
    angles: [1.2, -2.2, 0.4, 2.8] as const,
    pair: { a: 138, separation: 44, tempK: [4300, 3300] as const, angle: -1.1, relBeta: 0.44 },
  },
};

/** A, B, C and so on: a cluster has more stars than the kit has names for. */
const nameOf = (d: Draft, i: number): string => `${d.name} ${String.fromCharCode(65 + i)}`;
const tempOf = (b: BodySpec): number => (b.visual.type === 'star' ? b.visual.tempK : 0);
const starsOf = (d: Draft): BodySpec[] => d.bodies.filter((b) => b.kind === 'star');
const par = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, p.dwPar * p.node.boostFactor);

/** A small star that fits an anchor ring. The bigger one of a class, the hotter. */
function smallStar(d: Draft, rng: Rng, ring: number): LooseBody {
  const t = TUNING.chainStar;
  const cls = TUNING.classes[rng.weighted(TUNING.classes.map((c) => c.weight))]!;
  const size = rng.float();
  const star = makeStar(rng, {
    name: nameOf(d, starsOf(d).length),
    radius: ring * lerp(...t.share, size),
    tempK: lerp(cls.tempK[0], cls.tempK[1], size),
    mass: cls.mass,
  });
  star.heat!.rate *= t.heat;
  star.anchor = {
    ringRadius: ring,
    minRadius: Math.max(TABLES.chain.minRadius, star.radius + TABLES.chain.surface),
  };
  return { ...star, damage: TUNING.damage };
}

function giantStar(d: Draft, rng: Rng, index: number): LooseBody {
  const g = TUNING.core.giant;
  const star = makeStar(rng, {
    name: nameOf(d, index),
    radius: rng.range(...g.radius),
    tempK: rng.range(...g.tempK),
    mass: g.mass,
  });
  return { ...star, damage: TUNING.damage };
}

/** Makes an orbit run the other way through the same place at t = 0. */
function reverse(b: BodySpec): void {
  const o = b.orbit!;
  o.dir = o.dir === 1 ? -1 : 1;
  o.meanAnomaly0 = -o.meanAnomaly0;
}

/** Two stars around each other or, with a parent, around that. `gain` is the rapidity of each. */
function addTwins(
  d: Draft,
  rng: Rng,
  stars: [LooseBody, LooseBody],
  gain: number,
  parent: number,
): [BodySpec, BodySpec] {
  const rings = stars[0].anchor!.ringRadius + stars[1].anchor!.ringRadius;
  return addPair(d, stars[0], stars[1], {
    separation: rings * rng.range(...TUNING.core.separation),
    massRatio: 1,
    relBeta: 2 * tanh(gain * par(d.p)),
    angle: rng.range(0, TAU),
    parent,
  });
}

/** How far from its parent a pair reaches, rings included. */
const reachOf = (stars: readonly BodySpec[]): number =>
  Math.max(...stars.map((b) => b.orbit!.a + b.anchor!.ringRadius));

/** Puts two bodies on opposite sides of the centre lane at the moment a ship at par passes the middle. */
function straddle(d: Draft, rng: Rng, [a, b]: [BodySpec, BodySpec], jitter: number): void {
  aimBody(a, rng.range(-jitter, jitter), parTime(d.p, d.radius));
  aimPair(a, b);
}

function addQuad(d: Draft, rng: Rng): void {
  const { gain, ring, gap, jitter } = TUNING.core;
  const buoys = [0, 1].map((i) =>
    addBody(d, makeBarycentre(rng, `${d.name} buoy ${i + 1}`), -1, circular(1, 1, i * PI, d.dir)),
  ) as [BodySpec, BodySpec];
  const reach = buoys.map((buoy) => {
    const first = smallStar(d, rng, rng.range(...ring));
    const second = smallStar(d, rng, rng.range(...ring));
    second.name = nameOf(d, starsOf(d).length + 1);
    return reachOf(addTwins(d, rng, [first, second], gain.pair, buoy.id));
  });
  const a = (reach[0]! + reach[1]! + gap) / 2;
  for (const [i, buoy] of buoys.entries()) {
    buoy.orbit = circular(a, tanh(gain.buoy * par(d.p)), i * PI, d.dir);
    reverse(buoy);
  }
  straddle(d, rng, buoys, jitter);
}

function addGiants(d: Draft, rng: Rng): void {
  const { gain, ring, gap, jitter, runnerChance, runnerJitter } = TUNING.core;
  const buoy = addBody(d, makeBarycentre(rng, `${d.name} buoy`));
  const giants = addTwins(
    d,
    rng,
    [giantStar(d, rng, 0), giantStar(d, rng, 1)],
    gain.giant,
    buoy.id,
  );
  for (const b of giants) reverse(b);
  straddle(d, rng, giants, jitter);
  if (!rng.chance(runnerChance)) return;

  const size = rng.range(...ring);
  const orbit = circular(reachOf(giants) + gap + size, tanh(gain.runner * par(d.p)), 0, d.dir);
  const runners = [0, 1].map(() => addBody(d, smallStar(d, rng, size), -1, { ...orbit })) as [
    BodySpec,
    BodySpec,
  ];
  for (const b of runners) reverse(b);
  straddle(d, rng, runners, runnerJitter);
}

function addScoops(d: Draft): void {
  const s = TUNING.scoop;
  const hottest = starsOf(d).sort((a, b) => tempOf(b) - tempOf(a) || a.id - b.id);
  for (const star of hottest.slice(0, s.stars)) {
    star.scoop = {
      inner: s.inner * star.radius,
      outer: s.outer * star.radius,
      resource: 'boost',
      rate: s.rate,
    };
  }
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  const t = TUNING;
  const { calm, tight, spread } = t.stageRadius;
  for (let i = 0; i < t.layouts; i++) {
    const radius = lerp(calm, tight, p.node.tier) + rng.range(-spread, spread);
    const d = createDraft(rng, p, 'cluster', { radius });
    if (rng.chance(t.core.quadChance)) addQuad(d, rng);
    else addGiants(d, rng);
    const core = starsOf(d);
    const reach = Math.max(
      ...core.map((b) => radialExtent(d.bodies, b.id).hi + b.anchor!.ringRadius),
    );
    const offered = core.reduce((sum, b) => sum + atanh(maxBeta(d.bodies, b.id)), 0) / par(p);
    const chains = layChains(d, rng, {
      make: ({ ring }: ChainSlot) => smallStar(d, rng, ring),
      least: reach + t.chains.gap,
      ...(core.length > 2 ? t.chains.aroundFour : t.chains.aroundTwo),
      gain: t.chains.gain - offered,
    });
    if (!chains) continue;
    addScoops(d);
    const byHeat = [...core].sort((a, b) => tempOf(b) - tempOf(a));
    const hosts = byHeat.slice(0, 2).map((body) => ({ body, worth: 1 }));
    chainPickups(rng, d, chains, lootBudget(p), hosts);
    return finish(d);
  }
  return fallback(p);
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'cluster', { radius: f.radius, dir: 1 });
  const star = (tempK: number, index: number): LooseBody => ({
    ...makeStar(rng, { name: nameOf(d, index), radius: f.starRadius, tempK, mass: 1 }),
    damage: TUNING.damage,
  });
  const orbit = (a: number, angle: number, dir: 1 | -1) =>
    circular(a, keplerBeta(f.beta1, f.pair.a, a), angle, dir);
  const singles = f.orbits.map((a, i) =>
    addBody(d, star(f.tempK[i]!, i), -1, orbit(a, f.angles[i]!, i % 2 ? -1 : 1)),
  );
  const buoy = makeBarycentre(rng, `${d.name} buoy`);
  const root = addBody(d, buoy, -1, orbit(f.pair.a, f.pair.angle, 1));
  addPair(d, star(f.pair.tempK[0], 4), star(f.pair.tempK[1], 5), {
    separation: f.pair.separation,
    massRatio: 1,
    relBeta: f.pair.relBeta,
    angle: 0,
    parent: root.id,
  });
  sizeToPar(d.bodies, gainTarget(p));
  // The outermost star waits beside the port lane.
  aimBody(singles.at(-1)!, PI, laneTime(d, entryLanes(d.radius)[0]!.offset, 0));
  addScoops(d);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const cluster: ArchetypeDef = { id: 'cluster', generate, fallback };
