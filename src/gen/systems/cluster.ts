/**
 * A crowded star cluster: many stars on wide, slow orbits in both directions, some of them in tight
 * pairs. Pinball. Each star gives a small push or a free turn, and it is hot nearly everywhere.
 *
 * Speeds come first, from par. Then each star gets the first random orbit phase and direction that
 * keeps it clear of the stars already placed for as long as a stage lasts.
 */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, cos, hypot, lerp, makeRng, PI, sin, TAU, tanh, wrapPi } from '@/core';
import { type CheckOptions, entryRapidities } from './checks';
import {
  addBody,
  addPair,
  aimBody,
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
  parEntryW,
  sizeToPar,
  TABLES,
} from './kit';
import {
  addPrizes,
  encounter,
  type Mover,
  nested,
  orbitPath,
  pathError,
  portions,
  staysAway,
} from './kit-g6';
import {
  addPickup,
  fillArcs,
  type HarvestArc,
  harvestArcs,
  lootBudget,
  pickupArc,
} from './pickups';
import { radialExtent } from './rails';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stageRadius: [500, 580] as const,
  stars: [6, 12] as const,
  /** Fewest stars at tier 1: high tiers are crowded. */
  crowded: 10,
  pairs: [1, 3] as const,
  /** Orbit sizes lie between these, evenly spread with some jitter. */
  innermost: 45,
  /** Most eccentric orbit, for a lone star and for a pair, which needs more room. */
  eccentricity: [0.5, 0.12] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.1,
  /** Radius in su and temperature in K: red, orange and yellow, white, blue. */
  classes: [
    { weight: 4, radius: [10, 14], tempK: [2700, 3700], mass: 0.4 },
    { weight: 4, radius: [14, 19], tempK: [3900, 6200], mass: 1 },
    { weight: 2, radius: [18, 22], tempK: [6500, 9800], mass: 2 },
    { weight: 1.5, radius: [20, 26], tempK: [12000, 26000], mass: 6 },
  ] as const,
  /** Pinball: bouncing off one star is easily followed by another, so each costs half the usual. */
  damage: 1,
  pair: {
    /** Separation as a multiple of the two anchor rings side by side. */
    separation: [1.04, 1.2] as const,
    /** Speed of each star around its partner, relative to beta1. */
    relBeta: 4.4,
    /** Pairs are made of the smaller stars, or they would fill the stage. */
    largest: 14,
  },
  /** Boost scoop on the hottest stars, in stellar radii. It lies inside the heat. */
  scoop: { stars: 2, inner: 1.3, outer: 1.75, rate: 0.12 },
  spacing: {
    seconds: 120,
    step: 0.25,
    /** Stars never come closer than this share of their two heat zones. */
    heat: 0.6,
    /** Most of the time their anchor rings may overlap. The rule is 0.2. */
    rings: 0.18,
    /** Orbit phases tried per star before the layout is given up. */
    tries: 30,
    /** Drifters lined up so that a ship at par finds one in its lane. They take turns over the lanes. */
    aimed: 6,
    /** How far beside the star the lane runs, as a share of its anchor ring. The star fills 0.45 of it. */
    miss: [0.6, 0.85] as const,
    /** Clear space around a ship that coasts down the port lane. */
    berth: 2,
    /** Refinements of the moment the two meet. */
    aimSteps: 6,
  },
  loot: {
    /** One row of fuel between the stars: its share of the fuel, how many, and their distance in su. */
    rowShare: 0.3,
    row: [3, 4] as const,
    spacing: 17,
    tries: 160,
    clearance: 2,
    /** It lies between these shares of the stage radius, or farther out when the middle is full. */
    band: [0.06, 0.72] as const,
    farthest: 0.93,
  },
  /** Whole layouts tried before the fixed one is used. */
  layouts: 12,
  /**
   * Separate rings on circles between the two outer lanes, so those are always safe. The ring of the
   * outermost star crosses the port lane, the star itself never does.
   */
  fallback: {
    radius: 640,
    starRadius: 9.8,
    orbits: [24, 69, 205, 267.5] as const,
    // A red dwarf's heat ends short of its ring, so the outermost star leaves the lane cool.
    tempK: [8800, 14000, 5600, 3100] as const,
    angles: [1.2, -2.2, 0.4, 2.8] as const,
    pair: { a: 138, separation: 44, tempK: [4300, 3300] as const, angle: -1.1 },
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
  const star = makeStar(rng, {
    name,
    radius: lerp(cls.radius[0], cls.radius[1], size),
    tempK: lerp(cls.tempK[0], cls.tempK[1], size),
    mass: cls.mass,
  });
  return { ...star, damage: TUNING.damage };
}

/** The stars that move together: one star, or a barycentre with its two. */
interface Drifter {
  root: BodySpec;
  stars: BodySpec[];
}

/** A drifter whose orbit has its final size and speed. */
interface Tracked extends Drifter {
  path: Mover;
  /** One per star. */
  paths: Mover[];
}

function track(drifter: Drifter): Tracked {
  const { root, stars } = drifter;
  const path = orbitPath(root);
  const paths = stars.map((s) => (s === root ? path : nested(path, orbitPath(s))));
  return { ...drifter, path, paths };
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

/** How far a drifter's anchor rings reach from its root. */
const spanOf = ({ root, stars }: Drifter): number =>
  Math.max(...stars.map((s) => (s === root ? 0 : s.orbit!.a) + s.anchor!.ringRadius));

function keepsDistance(moved: Tracked, others: readonly Tracked[]): boolean {
  const { seconds, step, heat, rings } = TUNING.spacing;
  const span = spanOf(moved);
  return others.every((o) => {
    const lap = Math.max(o.root.orbit!.period, moved.root.orbit!.period, seconds);
    const watch = span + spanOf(o) + pathError;
    // Most never come near each other at all.
    const roots = encounter(moved.path, o.path, { from: 0, to: lap, step, watch });
    if (roots.nearest >= watch) return true;
    return moved.stars.every((a, i) =>
      o.stars.every((b, j) => {
        const [pa, pb] = [moved.paths[i]!, o.paths[j]!];
        const watch = a.anchor!.ringRadius + b.anchor!.ringRadius;
        const floor = heat * (a.heat!.radius + b.heat!.radius) + pathError;
        const stage = { from: 0, to: seconds, step, watch, floor };
        const met = encounter(pa, pb, stage);
        if (met.nearest < floor || met.within > rings * seconds) return false;
        // Later on they may pass closely, but they must never touch.
        const touch = a.radius + b.radius + pathError;
        const later = { from: seconds, to: lap, step, watch: touch, floor: touch };
        return encounter(pa, pb, later).nearest >= touch;
      }),
    );
  });
}

/** A ship that coasts down a lane, and how long it takes. */
function shipIn(d: Draft, lane: number, w: number): { ship: Mover; seconds: number } {
  const x = entryLanes(d.radius)[lane]!.offset;
  const half = Math.sqrt(d.radius * d.radius - x * x);
  const speed = C_SU * tanh(w);
  const at: Mover['at'] = (t, out) => {
    out.x = x;
    out.y = speed * t - half;
  };
  return { ship: { speed, at }, seconds: (2 * half) / speed };
}

/** Turns an orbit so that a ship at par in this lane flies through the star's anchor ring, off centre. */
function meetLane(d: Draft, rng: Rng, { root, stars, path }: Tracked, lane: number): void {
  const orbit = root.orbit!;
  // A pair turns, so aim beside the circle its stars run on.
  const inner = Math.max(...stars.map((s) => (s === root ? 0 : s.orbit!.a)));
  const miss = inner + rng.range(...TUNING.spacing.miss) * stars[0]!.anchor!.ringRadius;
  const side = rng.chance(0.5) ? 1 : -1;
  const x = entryLanes(d.radius)[lane]!.offset;
  const target = x + side * miss;
  const half = rng.chance(0.5) ? 1 : -1;
  const at = { x: 0, y: 0 };
  let y = 0;
  for (let i = 0; i < TUNING.spacing.aimSteps; i++) {
    path.at(laneTime(d, x, y), at);
    const r = hypot(at.x, at.y);
    // Too close to the centre ever to reach an outer lane.
    if (r < Math.abs(target)) return;
    y = half * Math.sqrt(r * r - target * target);
  }
  orbit.argPeri = wrapPi(orbit.argPeri + atan2(y, target) - atan2(at.y, at.x));
}

/** Gives every drifter a phase, a direction and an orientation. False when one of them does not fit. */
function placeDrifters(d: Draft, rng: Rng, drifters: readonly Tracked[]): boolean {
  const port = Math.abs(entryLanes(d.radius)[0]!.offset);
  // First the star that waits beside the port lane, then the pairs, which are the hardest to fit.
  const rank = (o: Tracked) => (o.root.orbit!.a > port && o.stars.length === 1 ? 0 : 1);
  const host = [...drifters].sort((a, b) => rank(a) - rank(b))[0];
  const order = drifters.filter((o) => o !== host).sort((a, b) => b.stars.length - a.stars.length);
  if (host) order.unshift(host);
  const ships = entryRapidities(d.p).map((w) => shipIn(d, 0, w));
  const { step, berth } = TUNING.spacing;
  // The port lane is the default one. It must be safe with no input.
  const leavesLane = ({ stars, paths }: Tracked) =>
    ships.every(({ ship, seconds }) =>
      stars.every((b, k) => {
        const reach = b.radius + SHIP_RADIUS_SU + berth;
        const pass = { from: 0, to: seconds, step, watch: reach, floor: reach };
        return encounter(paths[k]!, ship, pass).nearest >= reach;
      }),
    );
  const parShip = shipIn(d, 0, parEntryW(d.p));
  const meetsLane = ({ stars, paths }: Tracked) =>
    stars.some((b, k) => {
      const watch = b.anchor!.ringRadius - pathError;
      const pass = { from: 0, to: parShip.seconds, step, watch };
      return encounter(paths[k]!, parShip.ship, pass).nearest < watch;
    });
  return order.every((drifter, i) => {
    const orbit = drifter.root.orbit!;
    for (let k = 0; k < TUNING.spacing.tries; k++) {
      // The second one always runs against the first, so no cluster turns just one way.
      if (i === 1) orbit.dir = order[0]!.root.orbit!.dir === 1 ? -1 : 1;
      else orbit.dir = rng.chance(0.5) ? 1 : -1;
      orbit.argPeri = rng.range(-PI, PI);
      orbit.meanAnomaly0 = rng.range(-PI, PI);
      if (i < TUNING.spacing.aimed) meetLane(d, rng, drifter, i % 3);
      if (i === 0 && !meetsLane(drifter)) continue;
      if (leavesLane(drifter) && keepsDistance(drifter, order.slice(0, i))) return true;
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

/** A short row of fuel between the stars, where none comes by during the stage. */
function addFuelRow(d: Draft, rng: Rng, drifters: readonly Tracked[], total: number): boolean {
  const t = TUNING.loot;
  const { seconds, step } = TUNING.spacing;
  const zones = drifters.flatMap(({ stars, paths }) =>
    stars.map((b, i) => ({
      path: paths[i]!,
      lone: b.parent < 0,
      a: b.orbit!.a,
      reach: b.radius + SHIP_RADIUS_SU + t.clearance,
      ...radialExtent(d.bodies, b.id),
    })),
  );
  // The shared check compares distances from the centre: a lone star counts at its mean distance, a
  // star of a pair with everything it can reach.
  const isOpen = (r: number) =>
    zones.every((z) => (z.lone ? Math.abs(r - z.a) : Math.max(z.lo - r, r - z.hi)) >= z.reach);
  const isFree = (r: number, angle: number) =>
    zones.every(
      ({ path, lo, hi, reach }) =>
        r < lo - reach ||
        r > hi + reach ||
        staysAway(path, r * cos(angle), r * sin(angle), reach, seconds, step),
    );
  const count = rng.int(...t.row);
  for (let i = 0; i < t.tries; i++) {
    const outer = i < t.tries / 2 ? t.band[1] : t.farthest;
    const r = d.radius * Math.sqrt(rng.range(t.band[0] * t.band[0], outer * outer));
    const row = pickupArc(-1, r, rng.range(-PI, PI), ((count - 1) * t.spacing) / r, count);
    if (!isOpen(r) || !row.every((spot) => isFree(r, spot.angle0))) continue;
    for (const spot of row) addPickup(d, 'fuel', total / count, spot);
    return true;
  }
  return false;
}

/**
 * Harvest arcs around three or four stars, those near an outer lane first. In a crowd many stars have
 * room for one circle only, so stars with room for two or three go before them.
 */
function chooseHosts(d: Draft, rng: Rng, stars: readonly BodySpec[]): HarvestArc[][] {
  const { arc, clearance, hosts, hostShuffle } = TABLES.pickups;
  const wanted = rng.int(...hosts);
  const lane = Math.abs(entryLanes(d.radius)[0]!.offset);
  const distance = (b: BodySpec) => {
    const root = b.parent < 0 ? b : d.bodies[b.parent]!;
    return Math.abs(root.orbit!.a - lane) + rng.range(0, hostShuffle) * d.radius;
  };
  // Looking for free circles is slow, so stars too small for a second one wait at the end of the queue.
  const isSmall = ({ radius, anchor }: BodySpec) => {
    const least = Math.max(anchor!.minRadius, radius + SHIP_RADIUS_SU + clearance);
    return arc.reach * anchor!.ringRadius - least < arc.gap;
  };
  const order = stars
    .map((b) => ({ b, small: Number(isSmall(b)), off: distance(b) }))
    .sort((p, q) => p.small - q.small || p.off - q.off);
  const roomy: HarvestArc[][] = [];
  const narrow: HarvestArc[][] = [];
  for (const { b } of order) {
    if (roomy.length === wanted) break;
    const arcs = harvestArcs(d, rng, b);
    if (arcs.length) (arcs.length > 1 ? roomy : narrow).push(arcs);
  }
  return [...roomy, ...narrow].slice(0, wanted);
}

/** Fuel and scrap on harvest arcs, and the prizes at the ends of the innermost ones, hottest first. */
function addLoot(d: Draft, rng: Rng, drifters: readonly Tracked[]): void {
  const budget = lootBudget(d.p);
  const groups = chooseHosts(
    d,
    rng,
    drifters.flatMap((o) => o.stars),
  );
  const rowFuel = budget.fuel! * TUNING.loot.rowShare;
  const inRow = addFuelRow(d, rng, drifters, rowFuel) ? rowFuel : 0;
  const kinds = rng.shuffle(['fuel', 'scrap'] as const);
  const kindOf = new Map(groups.map(([arc], i) => [arc!.host, kinds[i % kinds.length]!]));
  const loot = { fuel: budget.fuel! - inRow, scrap: budget.scrap! };
  fillArcs(d, groups.flat(), loot, (arc) => [kindOf.get(arc.host)!]);

  const inner = groups.map(([arc]) => arc!).sort((a, b) => tempOf(b.host) - tempOf(a.host));
  const prizes = (['boost', 'snacks'] as const).flatMap((kind) => {
    if (!budget[kind]) return [];
    const [n, each] = portions(budget[kind], kind);
    return Array.from({ length: n }, () => [kind, each] as const);
  });
  const hull = rng.chance(TABLES.loot.hullChance) ? [['hull', TABLES.loot.hull] as const] : [];
  addPrizes(d, inner, [...prizes, ...hull]);
}

function complete(d: Draft, rng: Rng, drifters: readonly Tracked[]): SystemSpec {
  addScoops(drifters.flatMap((o) => o.stars));
  addLoot(d, rng, drifters);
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
    const tracked = drifters.map(track);
    if (placeDrifters(d, rng, tracked)) return complete(d, rng, tracked);
  }
  return fallback(p);
}

function fallback(p: GenParams): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, 'cluster', { radius: f.radius, dir: 1 });
  let named = 0;
  const star = (tempK: number): LooseBody => ({
    ...makeStar(rng, { name: nameOf(d, named++), radius: f.starRadius, tempK, mass: 1 }),
    damage: TUNING.damage,
  });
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
  // The outermost star waits beside the port lane.
  aimBody(drifters[f.orbits.length - 1]!.root, PI, laneTime(d, entryLanes(d.radius)[0]!.offset, 0));
  return complete(d, rng, drifters.map(track));
}

export const cluster: ArchetypeDef = { id: 'cluster', checks, generate, fallback };
