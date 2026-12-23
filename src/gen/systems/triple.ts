import type { Rng } from '@/contracts/core-api';
import type { BodySpec, FlareEvent, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, PI, TAU } from '@/core';
import { type Cast, castBody } from './cast';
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
  type LooseBody,
  makeBarycentre,
  makeStar,
  parTime,
  starName,
  TABLES,
} from './kit';
import {
  BESIDE_PAIR,
  firstWithRoom,
  fixedPlanets,
  gainBeside,
  type PlanetPlan,
  pairSpeed,
  parLoot,
  spreadLoot,
} from './kit-g4';
import { addPickup, lootBudget, pickupArc } from './pickups';
import type { PlanetClass, Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

interface Scene {
  cast: Cast;
  classes: readonly PlanetClass[];
  /** Temperature of the close stars, smallest to largest. */
  tempK: Range;
}

const TUNING = {
  stage: [490, 550] as const,
  pair: {
    separation: [86, 108] as const,
    /** Mass of the second star over the first. */
    massRatio: [0.6, 1] as const,
    /** Small suns in wide rings: a beginner can catch one, and the line has far to reel in. */
    radius: [10, 17] as const,
    mass: [0.6, 1.3] as const,
    ringGap: 3,
    /** What the quicker star carries, in units of par, and the speed it never passes. */
    share: 0.45,
    maxBeta: 0.4,
  },
  /**
   * When a ship at par in the port lane comes abreast of the pair, the quicker star is at one of these
   * angles, rad from +x in the frame where everything turns counter-clockwise.
   */
  meet: {
    /** The outer chain opens to starboard and leaves the way from the port lane to the pair free. */
    open: [-0.4, 3] as const,
    /** Mirrored, the outer chain lies along the port lane. */
    along: [0.9] as const,
    spread: 0.1,
    alongChance: 0.25,
  },
  /** A small red star far out, itself a link of the outer chain. */
  third: {
    radius: [8, 10] as const,
    tempK: [2700, 3700] as const,
    mass: 0.2,
    activity: 0.9,
  },
  /** Clear space between the rings of the pair and the lowest chain body's. */
  gap: 4,
  /** What the three suns have left of their worlds. One per system, so that few look alike. */
  scenes: [
    // An old, dim pair among ice and comets.
    {
      cast: { planet: 3, comet: 5, giant: 1 },
      classes: ['ice', 'ocean', 'rocky'],
      tempK: [3700, 4900],
    },
    // A young, hot pair that has baked everything near it.
    {
      cast: { planet: 6, asteroid: 3 },
      classes: ['lava', 'desert', 'rocky'],
      tempK: [6200, 8600],
    },
    // Three pulls at once have ground most planets to rubble, and ships with them.
    {
      cast: { asteroid: 5, wreck: 3, planet: 2 },
      classes: ['rocky', 'desert'],
      tempK: [4600, 6400],
    },
    // Giants that kept their distance.
    {
      cast: { giant: 5, planet: 4, asteroid: 1 },
      classes: ['terran', 'ocean', 'ice'],
      tempK: [5000, 6800],
    },
  ] satisfies Scene[] as readonly Scene[],
  beta1: 0.2,
  /** Small red stars flare. Only from this tier on. */
  flares: {
    fromTier: 0.4,
    first: 5,
    until: 150,
    every: [9, 6] as const,
    warn: 1.5,
    halfWidth: 0.4,
    speed: 40,
    thickness: 5,
    /** Long enough to sweep the ways in and out of the star's ring. */
    range: 80,
  },
  /**
   * The prize for threading the needle between the two close stars: a snack pod at their balance
   * point with scrap around it. Shares are of the stage's total.
   */
  stash: { scrap: 0.35, snacks: 0.6, pieces: 3, r: 5 },
};

interface StarPlan {
  radius: number;
  tempK: number;
}
interface Layout {
  stage: number;
  pair: [StarPlan, StarPlan];
  separation: number;
  massRatio: number;
  /** Angle of the first star at the start. When absent, the pair is timed to meet a ship. */
  pairAngle?: number;
  scene: Scene;
  third: StarPlan;
  /** Only the fallback names its planets and the orbit of the third star. Everything else gets chains. */
  fixed?: { third: { a: number; angle: number }; planets: PlanetPlan[] };
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 270 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 600,
  pair: [
    { radius: 14, tempK: 5600 },
    { radius: 12, tempK: 4600 },
  ],
  separation: 72,
  massRatio: 0.8,
  pairAngle: 0.4,
  scene: TUNING.scenes[3]!,
  third: { radius: 10, tempK: 3100 },
  fixed: {
    third: { a: 172, angle: 1.4 },
    planets: [
      { class: 'terran', radius: 3.2, a: 112, angle: 2.6 },
      { class: 'ice', radius: 3, a: 248, angle: -0.5 },
    ],
  },
  dir: 1,
};

function roll(rng: Rng): Layout {
  const { stage, pair, third, meet } = TUNING;
  const separation = rng.range(...pair.separation);
  const scene = rng.pick(TUNING.scenes);
  const closeStar = (): StarPlan => {
    const size = rng.float();
    return { radius: lerp(...pair.radius, size), tempK: lerp(...scene.tempK, size) };
  };
  return {
    stage: rng.range(...stage),
    pair: [closeStar(), closeStar()],
    separation,
    massRatio: rng.range(...pair.massRatio),
    scene,
    dir: rng.chance(meet.alongChance) ? -1 : 1,
    third: { radius: rng.range(...third.radius), tempK: rng.range(...third.tempK) },
  };
}

function addFlares(d: Draft, rng: Rng, star: BodySpec): void {
  const f = TUNING.flares;
  const events: FlareEvent[] = [];
  const every = lerp(...f.every, d.tier);
  for (let t0 = f.first + rng.range(0, every); t0 < f.until; t0 += every * rng.range(0.8, 1.2)) {
    events.push({
      t0,
      warn: f.warn,
      angle: rng.range(-PI, PI),
      halfWidth: f.halfWidth,
      speed: f.speed,
      range: f.range,
      thickness: f.thickness,
    });
  }
  d.hazards.push({ kind: 'flare', body: star.id, damage: 1, events });
}

/** Times the pair so that a ship at par in the port lane can turn in and catch the quicker star. */
function aimPairAtLane(d: Draft, rng: Rng, p: GenParams, pair: [BodySpec, BodySpec]): void {
  const lane = TABLES.stage.laneOffset * d.radius;
  const abreast = parTime(p, Math.sqrt(d.radius * d.radius - lane * lane));
  const { open, along, spread } = TUNING.meet;
  const angle = rng.pick(d.dir > 0 ? open : along) + rng.range(-spread, spread);
  // The mass ratio is never above 1, so the second star is the lighter and quicker one.
  aimBody(pair[1], d.dir > 0 ? angle : PI - angle, abreast);
  aimPair(pair[1], pair[0]);
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec | null {
  const t = TUNING;
  const d = createDraft(rng, p, 'triple', { radius: l.stage, dir: l.dir });
  const starOf = (plan: StarPlan, index: number, mass: number, activity?: number) =>
    makeStar(rng, { name: starName(d.name, index), ...plan, mass, activity });

  const pair = addPair(
    d,
    starOf(l.pair[0], 0, rng.range(...t.pair.mass)),
    starOf(l.pair[1], 1, rng.range(...t.pair.mass)),
    {
      separation: l.separation,
      massRatio: l.massRatio,
      relBeta: pairSpeed(p, t.pair.share, l.massRatio, t.pair.maxBeta),
      angle: l.pairAngle ?? 0,
    },
  );
  // Far wider than their size asks for: the two rings all but touch.
  for (const star of pair) star.anchor!.ringRadius = (l.separation - t.pair.ringGap) / 2;
  if (l.pairAngle === undefined) aimPairAtLane(d, rng, p, pair);
  const buoy = addBody(d, makeBarycentre(rng, `${d.name} AB buoy`));
  const loose: LooseBody = starOf(l.third, 2, t.third.mass, t.third.activity);
  // Any link of the outer chain but never a gate: its flares would cover the start of a lane.
  let before = rng.int(0, BESIDE_PAIR.outer[0] - 1);
  const chains = l.fixed
    ? null
    : layChains(d, rng, {
        least: t.gap + Math.max(...pair.map((b) => b.orbit!.a + b.anchor!.ringRadius)),
        gain: gainBeside(p, pair),
        ...BESIDE_PAIR,
        make: (slot) => {
          if (slot.role === 'outer' && before-- === 0) return loose;
          return castBody(d, rng, slot, l.scene.cast, l.scene.classes);
        },
      });
  if (l.fixed) {
    const { third, planets } = l.fixed;
    addBody(d, loose, -1, circular(third.a, t.beta1, third.angle, d.dir));
    fixedPlanets(d, rng, planets, t.beta1);
  } else if (!chains) return null;

  const third = d.bodies.find((b) => b.name === loose.name)!;
  if (p.node.tier > t.flares.fromTier && chains) addFlares(d, rng, third);

  const budget = lootBudget(p);
  const { pieces, r } = t.stash;
  addPickup(d, 'snacks', t.stash.snacks * parLoot(budget, 'snacks'), {
    body: buoy.id,
    r: 0,
    angle0: 0,
    angVel: 0,
  });
  for (const spot of pickupArc(buoy.id, r, 0, (TAU * (pieces - 1)) / pieces, pieces)) {
    addPickup(d, 'scrap', (t.stash.scrap * parLoot(budget, 'scrap')) / pieces, spot);
  }
  spreadLoot(rng, d, chains, budget, pair);
  return finish(d);
}

const fallback = (p: GenParams): SystemSpec => build(makeRng(p.node.seed), p, FALLBACK)!;

/**
 * Three suns. Two of them whirl around each other in the middle with a prize between them, and the
 * outer chain swings around the third, a small red star that flares.
 */
export const triple: ArchetypeDef = {
  id: 'triple',
  generate: (rng, p) => firstWithRoom(() => build(rng, p, roll(rng))) ?? fallback(p),
  fallback,
};
