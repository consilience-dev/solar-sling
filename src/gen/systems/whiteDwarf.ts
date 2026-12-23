import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, PI, TAU, tanh } from '@/core';
import { type Cast, castBody, chainPickups } from './cast';
import { layChains } from './chains';
import {
  addBody,
  addPair,
  aimBody,
  aimPair,
  circular,
  createDraft,
  type Draft,
  finish,
  keplerBeta,
  makeAsteroid,
  makeCompact,
  makePlanet,
  makeStar,
  parTime,
  planetName,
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
  parGain,
  parLoot,
  rockRing,
  spreadLoot,
} from './kit-g4';
import { addPickup, fillArcs, type Loot, lootBudget } from './pickups';
import type { Range } from './tables';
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
  /** What the dying star left behind. Each system has mostly one kind of it. */
  casts: [
    { asteroid: 7, planet: 1, comet: 1, wreck: 1 },
    { comet: 6, asteroid: 2, planet: 1, wreck: 1 },
    { planet: 6, asteroid: 2, comet: 1 },
    { wreck: 4, asteroid: 4, planet: 1 },
  ] satisfies Cast[],
  /** Fourteen bodies are the most: two shards leave room for one link less. */
  innerBesideShards: [3, 4] as Range,
  /** Speed on top of what is usual, for the chains, in units of par. */
  extraGain: 1.3,
  classes: ['rocky', 'lava', 'desert', 'ice'] as const,
  beta1: 0.25,
  /**
   * What circles in the middle climbs coreward just when a ship at par gets there after one swing at a
   * gate: a release along its orbit is then a good one. Seconds for that swing, and the spread in rad.
   */
  meet: { hold: 2, spread: 0.2 },
  /**
   * A dwarf without a companion has something else that circles close and quick: a giant that outlived
   * the star and is now larger than it, or a world torn in two whose halves share one orbit.
   * `share` is the speed of each body in units of par.
   */
  survivors: {
    giantChance: 0.5,
    /** Space between the dwarf's ring and theirs. */
    room: [4, 26] as const,
    giant: { count: 1, share: 0.65, radius: [5, 6.2] as Range },
    shards: { count: 2, share: 0.65, radius: [2.2, 2.8] as Range },
  },
  companion: {
    chance: 0.35,
    separation: [60, 110] as const,
    radius: [9, 24] as const,
    ringGap: 3,
    /** Mass of the companion over the dwarf's: the more, the wider and faster the dwarf swings. */
    massRatio: [2, 3] as const,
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
  companion: { radius: number; separation: number; massRatio: number } | null;
  survivors?: { kind: 'giant' | 'shards'; room: number };
  cast: Cast;
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 207 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 460,
  tempK: 14000,
  companion: null,
  cast: TUNING.casts[0]!,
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
    companion = { radius, separation, massRatio };
  }
  return {
    stage,
    tempK: rng.range(...t.tempK),
    companion,
    survivors: companion
      ? undefined
      : {
          kind: rng.chance(t.survivors.giantChance) ? 'giant' : 'shards',
          room: rng.range(...t.survivors.room),
        },
    cast: rng.pick(t.casts),
  };
}

/** Puts `body` on the side where it moves coreward, for the moment when a ship at par arrives. */
function meetShip(d: Draft, rng: Rng, body: BodySpec): void {
  const { hold, spread } = TUNING.meet;
  const seconds = hold + parTime(d.p, d.radius);
  aimBody(body, (d.dir > 0 ? 0 : PI) + rng.range(-spread, spread), seconds);
}

/** The bodies that skim the dwarf, evenly spaced on one quick orbit. */
function addSurvivors(d: Draft, rng: Rng, dwarf: BodySpec, l: NonNullable<Layout['survivors']>) {
  const { count, share, radius } = TUNING.survivors[l.kind];
  const beta = tanh(share * parGain(d.p));
  const placed: BodySpec[] = [];
  for (let i = 0; i < count; i++) {
    const name = planetName(d.name, i);
    const size = rng.range(...radius);
    const body =
      l.kind === 'giant'
        ? makePlanet(rng, {
            name,
            class: rng.pick(['gasGiant', 'iceGiant'] as const),
            radius: size,
          })
        : makeAsteroid(rng, name, size);
    const a = dwarf.anchor!.ringRadius + l.room + body.anchor!.ringRadius;
    placed.push(addBody(d, body, -1, circular(a, beta, 0, d.dir)));
  }
  meetShip(d, rng, placed[0]!);
  if (placed[1]) aimPair(placed[0]!, placed[1]);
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
    const { radius, separation, massRatio } = l.companion;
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
      angle: 0,
    });
    meetShip(d, rng, pair[0]);
    aimPair(pair[0], pair[1]);
    dwarf = pair[0];
  } else {
    dwarf = addBody(d, loose);
  }
  if (l.survivors) addSurvivors(d, rng, dwarf, l.survivors);
  const middle = [...d.bodies];
  const close = middle.filter((b) => b.kind !== 'star' && b !== dwarf);
  const chains = l.planets
    ? null
    : layChains(d, rng, {
        least: t.gap + Math.max(...middle.map((b) => (b.orbit?.a ?? 0) + b.anchor!.ringRadius)),
        // The bodies close to the dwarf already have the first letters.
        make: (slot) =>
          castBody(d, rng, { ...slot, index: slot.index + close.length }, l.cast, t.classes),
        gain: gainBeside(p, middle) + t.extraGain,
        outer: BESIDE_PAIR.outer,
        inner: close.length > 1 ? t.innerBesideShards : BESIDE_PAIR.inner,
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1);
  else if (!chains) return null;
  const budget = lootBudget(p);
  addRubble(d, rng, dwarf, budget);
  if (chains) {
    chainPickups(
      rng,
      d,
      chains,
      budget,
      close.map((body) => ({ body, worth: 1 })),
    );
  } else spreadLoot(rng, d, null, budget, [dwarf]);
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
