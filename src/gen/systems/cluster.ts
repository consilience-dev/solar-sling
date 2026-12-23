/**
 * A crowded star cluster: many stars on wide, slow orbits in both directions, some of them in tight
 * pairs. Pinball. Each star gives a small push or a free turn, and it is hot nearly everywhere.
 *
 * Speeds come first, from par. Then each star gets the first random orbit phase and direction that
 * keeps it clear of the stars already placed for as long as a stage lasts.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { clamp, cos, lerp, makeRng, PI, sin, TAU } from '@/core';
import type { CheckOptions } from './checks';
import {
  addBody,
  addPair,
  circular,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  type LooseBody,
  makeBarycentre,
  makeStar,
  sizeToPar,
  TABLES,
} from './kit';
import { encounter, portions, staysAway } from './kit-g6';
import { addPickup, lootBudget } from './pickups';
import { radialExtent } from './rails';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stageRadius: [600, 680] as const,
  stars: [6, 12] as const,
  /** Fewest stars at tier 1: high tiers are crowded. */
  crowded: 9,
  pairs: [1, 3] as const,
  /** Orbit sizes lie between these, evenly spread with some jitter. */
  innermost: 45,
  /** Most eccentric orbit, for a lone star and for a pair, which needs more room. */
  eccentricity: [0.5, 0.12] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.12,
  /** Radius in su and temperature in K: red, orange and yellow, white, blue. */
  classes: [
    { weight: 4, radius: [9, 12], tempK: [2700, 3700], mass: 0.4 },
    { weight: 4, radius: [11, 15], tempK: [3900, 6200], mass: 1 },
    { weight: 2, radius: [13, 17], tempK: [6500, 9800], mass: 2 },
    { weight: 1.5, radius: [15, 20], tempK: [12000, 26000], mass: 6 },
  ] as const,
  pair: {
    /** Separation as a multiple of the two anchor rings side by side. */
    separation: [1.04, 1.2] as const,
    /** Speed of each star around its partner, relative to beta1. */
    relBeta: 1.9,
    /** Pairs are made of the smaller stars, or they would fill the stage. */
    largest: 12.5,
  },
  /** Boost scoop on the hottest stars, in stellar radii. It lies inside the heat. */
  scoop: { stars: 2, inner: 1.3, outer: 1.95, rate: 0.12 },
  spacing: {
    seconds: 120,
    step: 0.25,
    /** Stars never come closer than this share of their two heat zones. */
    heat: 0.6,
    /** Most of the time their anchor rings may overlap. The rule is 0.2. */
    rings: 0.18,
    /** Orbit phases tried per star before the layout is given up. */
    tries: 24,
  },
  loot: {
    /** Pickups per group, spacing along the arc in su, and how often a new place is tried. */
    group: [3, 4] as const,
    spacing: 17,
    tries: 60,
    clearance: 3,
    /** Groups lie between these shares of the stage radius. */
    band: [0.12, 0.8] as const,
  },
  /** Whole layouts tried before the fixed one is used. */
  layouts: 12,
  /** Separate rings on circles that stay between the two outer lanes, so those are always safe. */
  fallback: {
    radius: 640,
    starRadius: 9.8,
    orbits: [24, 69, 114, 159] as const,
    tempK: [3100, 14000, 5600, 8800] as const,
    angles: [1.2, -2.2, 0.4, 2.8] as const,
    pair: { a: 228, separation: 44, tempK: [4300, 3300] as const, angle: -1.1 },
  },
};

/** A to L: a cluster has more stars than the kit has names for. */
const nameOf = (d: Draft, i: number): string => `${d.name} ${String.fromCharCode(65 + i)}`;

type Class = (typeof TUNING.classes)[number];

/** Rings of drifting stars meet now and then. How often is limited here, not in the shared check. */
const MOST_BODIES = TUNING.stars[1] + TUNING.pairs[1];
const checks: CheckOptions = {
  allowRings: Array.from({ length: MOST_BODIES * MOST_BODIES }, (_, i): [number, number] => [
    Math.floor(i / MOST_BODIES),
    i % MOST_BODIES,
  ]).filter(([a, b]) => a < b),
};

function drawStar(rng: Rng, name: string, cls: Class): LooseBody {
  // The bigger a dwarf star, the hotter.
  const size = rng.float();
  return makeStar(rng, {
    name,
    radius: lerp(cls.radius[0], cls.radius[1], size),
    tempK: lerp(cls.tempK[0], cls.tempK[1], size),
    mass: cls.mass,
  });
}

/** The stars that move together: one star, or a barycentre with its two. */
interface Drifter {
  root: BodySpec;
  stars: BodySpec[];
}

function addDrifters(d: Draft, rng: Rng, count: number, pairs: number): Drifter[] {
  const t = TUNING;
  const singles = count - 2 * pairs;
  const small = t.classes.filter((c) => c.radius[1] <= t.pair.largest || c === t.classes[0]);
  let named = 0;
  const draw = (from: readonly Class[]) =>
    drawStar(rng, nameOf(d, named++), from[rng.weighted(from.map((c) => c.weight))]!);
  const loose: LooseBody[][] = [
    ...Array.from({ length: singles }, () => [draw(t.classes)]),
    ...Array.from({ length: pairs }, () => [draw(small), draw(small)]),
  ];

  const slots = rng.shuffle(loose);
  return slots.map((stars, i) => {
    const [a, b] = stars as [LooseBody, LooseBody?];
    const reach = b
      ? (a.anchor!.ringRadius + b.anchor!.ringRadius) * rng.range(...t.pair.separation)
      : 0;
    const ring = Math.max(...stars.map((s) => s.anchor!.ringRadius));
    const outermost = d.radius - TABLES.stage.rimMargin - ring - reach;
    const share = (i + rng.range(0.2, 0.9)) / slots.length;
    const size = lerp(t.innermost, outermost, Math.sqrt(share));
    // The far end of an eccentric orbit must stay inside the stage too.
    const e = Math.min(rng.range(0, t.eccentricity[b ? 1 : 0]), outermost / size - 1);
    const orbit = { ...circular(size, keplerBeta(t.beta1, d.radius / 2, size), 0, d.dir), e };
    if (!b) {
      const star = addBody(d, a, -1, orbit);
      return { root: star, stars: [star] };
    }
    const [heavy, light] = a.mass >= b.mass ? [a, b] : [b, a];
    const root = addBody(d, makeBarycentre(rng, `${a.name} and ${b.name} buoy`), -1, orbit);
    const pair = addPair(d, heavy, light, {
      separation: reach,
      massRatio: clamp(light.mass / heavy.mass, 0.5, 1),
      relBeta: t.beta1 * t.pair.relBeta,
      angle: rng.range(0, TAU),
      parent: root.id,
    });
    return { root, stars: pair };
  });
}

function keepsDistance(d: Draft, moved: Drifter, others: readonly Drifter[]): boolean {
  const s = TUNING.spacing;
  return others.every((o) =>
    moved.stars.every((a) =>
      o.stars.every((b) => {
        const rings = a.anchor!.ringRadius + b.anchor!.ringRadius;
        const met = encounter(d.bodies, a.id, b.id, rings, s.seconds, s.step);
        if (met.nearest < s.heat * (a.heat!.radius + b.heat!.radius)) return false;
        if (met.within > s.rings) return false;
        // Later on they may pass closely, but they must never touch.
        const touch = a.radius + b.radius;
        const lap = Math.max(o.root.orbit!.period, moved.root.orbit!.period);
        return encounter(d.bodies, a.id, b.id, touch, lap, s.step).nearest > touch;
      }),
    ),
  );
}

/** Gives every drifter a phase, a direction and an orientation. False when one of them does not fit. */
function placeDrifters(d: Draft, rng: Rng, drifters: readonly Drifter[]): boolean {
  // The widest ones are the hardest to fit.
  const order = [...drifters].sort((a, b) => b.stars.length - a.stars.length);
  return order.every((drifter, i) => {
    const orbit = drifter.root.orbit!;
    for (let k = 0; k < TUNING.spacing.tries; k++) {
      orbit.dir = rng.chance(0.5) ? 1 : -1;
      orbit.argPeri = rng.range(-PI, PI);
      orbit.meanAnomaly0 = rng.range(-PI, PI);
      if (keepsDistance(d, drifter, order.slice(0, i))) return true;
    }
    return false;
  });
}

const tempOf = (b: BodySpec): number => (b.visual.type === 'star' ? b.visual.tempK : 0);

function addScoops(stars: readonly BodySpec[]): void {
  const s = TUNING.scoop;
  const hottest = [...stars].sort((a, b) => tempOf(b) - tempOf(a) || a.id - b.id);
  for (const star of hottest.slice(0, s.stars)) {
    star.scoop = {
      inner: s.inner * star.radius,
      outer: s.outer * star.radius,
      resource: 'boost',
      rate: s.rate,
    };
  }
}

/** Short arcs of pickups in the lanes between the stars, where no star comes by during the stage. */
function addLoot(d: Draft, rng: Rng, stars: readonly BodySpec[]): void {
  const t = TUNING.loot;
  const budget = lootBudget(d.p);
  const queue: Array<[kind: 'fuel' | 'scrap' | 'snacks' | 'boost' | 'hull', amount: number]> = [];
  for (const kind of ['fuel', 'scrap', 'snacks', 'boost'] as const) {
    if (!budget[kind]) continue;
    const [n, each] = portions(budget[kind], kind);
    for (let i = 0; i < n; i++) queue.push([kind, each]);
  }
  if (rng.chance(TABLES.loot.hullChance)) queue.push(['hull', TABLES.loot.hull]);
  const isFree = (r: number, angle: number) =>
    stars.every((b) => {
      const reach = b.radius + SHIP_RADIUS_SU + t.clearance;
      // The shared check compares distances from the centre, so keep those apart as well.
      const { lo, hi } =
        b.parent < 0 ? { lo: b.orbit!.a, hi: b.orbit!.a } : radialExtent(d.bodies, b.id);
      if (r > lo - reach && r < hi + reach) return false;
      const { seconds, step } = TUNING.spacing;
      return staysAway(d.bodies, b.id, r * cos(angle), r * sin(angle), reach, seconds, step);
    });
  while (queue.length) {
    const count = Math.min(queue.length, rng.int(...t.group));
    let spots: Array<{ r: number; angle: number }> = [];
    for (let i = 0; i < t.tries; i++) {
      const r = d.radius * Math.sqrt(rng.range(t.band[0] * t.band[0], t.band[1] * t.band[1]));
      const from = rng.range(-PI, PI);
      const arc = Array.from({ length: count }, (_, k) => ({
        r,
        angle: from + (k * t.spacing) / r,
      })).filter((s) => isFree(s.r, s.angle));
      if (arc.length > spots.length) spots = arc;
      if (spots.length === count) break;
    }
    if (!spots.length) return;
    for (const { r, angle } of spots) {
      const [kind, amount] = queue.shift()!;
      addPickup(d, kind, amount, { body: -1, r, angle0: angle, angVel: 0 });
    }
  }
}

const starsOf = (drifters: readonly Drifter[]): BodySpec[] => drifters.flatMap((o) => o.stars);

function complete(d: Draft, rng: Rng, drifters: readonly Drifter[]): SystemSpec {
  const stars = starsOf(drifters);
  addScoops(stars);
  addLoot(d, rng, stars);
  return finish(d);
}

function generate(rng: Rng, p: GenParams): SystemSpec {
  const t = TUNING;
  for (let i = 0; i < t.layouts; i++) {
    const d = createDraft(rng, p, 'cluster', { radius: rng.range(...t.stageRadius) });
    const count = rng.int(Math.round(lerp(t.stars[0], t.crowded, p.node.tier)), t.stars[1]);
    const pairs = Math.min(rng.int(...t.pairs), Math.floor(count / 3));
    const drifters = addDrifters(d, rng, count, pairs);
    sizeToPar(d.bodies, gainTarget(p));
    if (placeDrifters(d, rng, drifters)) return complete(d, rng, drifters);
  }
  return fallback(p);
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'cluster', { radius: f.radius, dir: 1 });
  let named = 0;
  const star = (tempK: number) =>
    makeStar(rng, { name: nameOf(d, named++), radius: f.starRadius, tempK, mass: 1 });
  const orbit = (a: number, angle: number, dir: 1 | -1) =>
    circular(a, keplerBeta(TUNING.beta1, f.pair.a, a), angle, dir);
  const drifters: Drifter[] = f.orbits.map((a, i) => {
    const body = addBody(d, star(f.tempK[i]!), -1, orbit(a, f.angles[i]!, i % 2 ? -1 : 1));
    return { root: body, stars: [body] };
  });
  const root = addBody(
    d,
    makeBarycentre(rng, `${d.name} buoy`),
    -1,
    orbit(f.pair.a, f.pair.angle, 1),
  );
  const stars = addPair(d, star(f.pair.tempK[0]), star(f.pair.tempK[1]), {
    separation: f.pair.separation,
    massRatio: 1,
    relBeta: TUNING.beta1 * TUNING.pair.relBeta,
    angle: 0,
    parent: root.id,
  });
  drifters.push({ root, stars });
  sizeToPar(d.bodies, gainTarget(p));
  return complete(d, rng, drifters);
}

export const cluster: ArchetypeDef = { id: 'cluster', checks, generate, fallback };
