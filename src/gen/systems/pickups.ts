import type { Rng } from '@/contracts/core-api';
import type { Vec2 } from '@/contracts/math';
import type { ResourceKind } from '@/contracts/run';
import type { BodySpec, PickupSpec, SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, derive, hypot, lerp, log, makeRng, PI } from '@/core';
import type { Draft } from './kit';
import { closestApproach, maxRadius, radialExtent } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

export type Loot = Partial<Record<ResourceKind, number>>;
type Spot = Pick<PickupSpec, 'body' | 'r' | 'angle0' | 'angVel'>;

/** Par loot of a stage: the base income plus a bonus on what the map advertises. */
export function lootBudget(p: GenParams): Loot {
  const { loot } = TABLES;
  const rich = (kind: ResourceKind) => (p.node.preview.loot.includes(kind) ? loot.richMul : 1);
  const second = p.node.preview.loot.includes('snacks')
    ? loot.secondSnack.rich
    : loot.secondSnack.plain;
  const budget: Loot = {
    fuel: p.balance.par.parFuelIncome * rich('fuel'),
    // The first stage is the same lesson in every run, so it always has one.
    snacks: p.node.layer > 0 && makeRng(derive(p.node.seed, 'snacks')).chance(second) ? 2 : 1,
    scrap: loot.scrap * rich('scrap'),
  };
  if (p.node.preview.loot.includes('exotic')) budget.exotic = loot.exotic;
  if (p.node.preview.loot.includes('boost')) budget.boost = loot.boost;
  return budget;
}

/** Sum of pickup amounts per kind. Scoop bands are extra. */
export function lootTotals(spec: Pick<SystemSpec, 'pickups'>): Loot {
  const total: Loot = {};
  for (const k of spec.pickups) total[k.kind] = (total[k.kind] ?? 0) + k.amount;
  return total;
}

export function addPickup(d: Draft, kind: ResourceKind, amount: number, spot: Spot): void {
  d.pickups.push({ id: d.pickups.length, kind, amount, ...spot });
}

/** `count` spots on a circle around a body, from angle `from` through `span` radians. */
export function pickupArc(
  body: number,
  r: number,
  from: number,
  span: number,
  count: number,
  angVel = 0,
): Spot[] {
  const step = count > 1 ? span / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => ({ body, r, angle0: from + step * i, angVel }));
}

/** Spots on a line running coreward at a fixed `x`. */
export function trailSpots(x: number, fromY: number, step: number, count: number): Spot[] {
  return Array.from({ length: count }, (_, i) => {
    const y = fromY + i * step;
    return { body: -1, r: hypot(x, y), angle0: atan2(y, x), angVel: 0 };
  });
}

/** True when nothing ever sweeps over a fixed point this far from the origin. */
function staysClear(d: Draft, r: number): boolean {
  if (r > d.radius - TABLES.stage.rimMargin) return false;
  return d.bodies.every((b) => {
    if (b.collide === 'none') return true;
    const { lo, hi } = radialExtent(d.bodies, b.id);
    const pad = b.radius + SHIP_RADIUS_SU + TABLES.pickups.clearance;
    return r < lo - pad || r > hi + pad;
  });
}

/** One sweep of pickups around a body: reel to its radius and follow it round. */
export interface HarvestArc {
  host: BodySpec;
  r: number;
  /** Share of the loot, relative to the innermost arc, which has 1. */
  weight: number;
  /** In the order a ship passes them when it turns the way the bodies orbit. */
  spots: Spot[];
  /** The next free place on the same circle, for a prize at the end of the sweep. */
  beyond: Spot;
}

export interface HarvestOptions {
  /** Smallest radius for the innermost arc, su. The default is as close as the anchor lets a ship go. */
  least?: number;
  /** Largest radius for the outermost arc, su. */
  most?: number;
  /** Arcs wanted. There are fewer where there is no room. */
  count?: number;
}

/** True when no other body ever comes near the circle of radius `r` around `host`. */
function circleIsFree(d: Draft, host: BodySpec, r: number): boolean {
  if (radialExtent(d.bodies, host.id).hi + r > d.radius) return false;
  return d.bodies.every((b) => {
    if (b === host || b.collide === 'none') return true;
    const pad = maxRadius(b) + SHIP_RADIUS_SU + TABLES.pickups.clearance;
    if (b.parent === host.id && b.orbit) {
      const { a, e } = b.orbit;
      return r < a * (1 - e) - pad || r > a * (1 + e) + pad;
    }
    const [mine, theirs] = [radialExtent(d.bodies, host.id), radialExtent(d.bodies, b.id)];
    if (Math.max(theirs.lo - mine.hi, mine.lo - theirs.hi) > r + pad) return true;
    return closestApproach(d, host.id, b.id, true) > r + pad;
  });
}

/**
 * Two or three arcs at different radii around a body, innermost first. Together they form a spiral:
 * a ship that reels in as it spins sweeps the outer arc, then the next one in, and ends on the
 * innermost one where it should let go to fly coreward. Empty when there is no room for even one.
 */
export function harvestArcs(
  d: Draft,
  rng: Rng,
  host: BodySpec,
  o: HarvestOptions = {},
): HarvestArc[] {
  const t = TABLES.pickups.arc;
  if (!host.anchor) return [];
  const { ringRadius, minRadius } = host.anchor;
  const surface = maxRadius(host) + SHIP_RADIUS_SU + TABLES.pickups.clearance;
  const least = Math.max(surface, minRadius, o.least ?? 0);
  const most = Math.min(t.reach * ringRadius, o.most ?? ringRadius);
  const wanted = o.count ?? rng.int(...t.perBody);

  const radii: number[] = [];
  let next = least;
  while (radii.length < wanted) {
    while (next <= most && !circleIsFree(d, host, next)) next += t.search;
    if (next > most) break;
    radii.push(next);
    const even = (most - next) / Math.max(1, wanted - radii.length);
    next += Math.max(t.gap, even * rng.range(t.evenShare, 1));
  }

  let end = d.dir > 0 ? 0 : PI;
  return radii.map((r, i) => {
    const [narrow, wide] = t.span;
    const roomy = ((t.count[0] - 1) * t.step[0]) / r;
    const tight = ((t.count[1] - 1) * t.step[1]) / r;
    const span = clamp(rng.range(narrow, wide), Math.min(roomy, wide), Math.max(tight, narrow));
    const count = Math.round(clamp((span * r) / rng.range(...t.step) + 1, ...t.count));
    const from = end - d.dir * span;
    const beyond = end + (d.dir * span) / (count - 1);
    const spots = pickupArc(host.id, r, from, d.dir * span, count);
    const outer = radii[i + 1] ?? r;
    const seconds = log(outer / r) / t.reelRate;
    end = from - (d.dir * seconds * t.spinSpeed) / Math.sqrt(outer * r);
    const weight = t.weight[Math.min(i, t.weight.length - 1)]!;
    return { host, r, weight, spots, beyond: { body: host.id, r, angle0: beyond, angVel: 0 } };
  });
}

/**
 * Shares `loot` out over arcs. Each arc gets its weight's worth, and its last pickup counts double.
 * `kindsOf` names what an arc holds; an arc with two kinds alternates them.
 */
export function fillArcs(
  d: Draft,
  arcs: readonly HarvestArc[],
  loot: Loot,
  kindsOf: (arc: HarvestArc) => readonly ResourceKind[],
): void {
  const { lastWorth } = TABLES.pickups.arc;
  const shares: Array<{ kind: ResourceKind; share: number; spot: Spot }> = [];
  const total: Loot = {};
  for (const arc of arcs) {
    const kinds = kindsOf(arc);
    if (kinds.length === 0) continue;
    const parts = arc.spots.length - 1 + lastWorth;
    arc.spots.forEach((spot, i) => {
      const last = i === arc.spots.length - 1;
      const kind = kinds[i % kinds.length]!;
      const share = (arc.weight * (last ? lastWorth : 1)) / parts;
      shares.push({ kind, share, spot });
      total[kind] = (total[kind] ?? 0) + share;
    });
  }
  for (const { kind, share, spot } of shares) {
    addPickup(d, kind, ((loot[kind] ?? 0) * share) / total[kind]!, spot);
  }
}

/** Innermost arc of a hot body: just inside the heat, where the automatic reel does not go. */
const brink = (host: BodySpec): number =>
  host.heat
    ? Math.min(
        TABLES.pickups.brink * host.heat.radius,
        TABLES.pickups.arc.reach * host.anchor!.ringRadius,
      )
    : 0;

/** The body at rest in the middle, when a ship can swing around it. */
const centreOf = (d: Draft): BodySpec | undefined =>
  d.bodies.find((b) => b.anchor && !b.orbit && b.parent < 0 && b.kind !== 'station');

/** Bodies worth swinging around, those near an outer lane first, where most ships pass. */
function movers(d: Draft, rng: Rng): BodySpec[] {
  const lane = TABLES.stage.laneOffset * d.radius;
  const { hostShuffle } = TABLES.pickups;
  return d.bodies
    .filter((b) => b.anchor && b.orbit && b.kind !== 'station' && b.kind !== 'moon')
    .map((b) => ({
      b,
      off: Math.abs(b.orbit!.a - lane) + rng.range(0, hostShuffle) * d.radius,
    }))
    .sort((p, q) => p.off - q.off)
    .map(({ b }) => b);
}

/**
 * Where a well-timed swing around this body sends the ship: a line running coreward from the side
 * of the system where bodies move coreward (east when everything turns counter-clockwise).
 */
function releaseTrail(d: Draft, host: BodySpec, count: number): Spot[] {
  const t = TABLES.pickups;
  const x = d.dir * (host.orbit!.a + t.trailOffset * host.anchor!.ringRadius);
  return trailSpots(x, t.trailStart, t.trailStep, 2 * count)
    .filter((spot) => staysClear(d, spot.r))
    .slice(0, count);
}

/** The points of a path that no body ever sweeps over. */
const pathSpots = (d: Draft, path: readonly Vec2[]): Spot[] =>
  path
    .map(({ x, y }) => ({ body: -1, r: hypot(x, y), angle0: atan2(y, x), angVel: 0 }))
    .filter((spot) => staysClear(d, spot.r));

export interface SprinkleOptions {
  /** Smallest radius of the innermost arc per body id, where the default would be too cruel. */
  least?: Readonly<Record<number, number>>;
  /** Bodies that get arcs, instead of the kit's own choice, with the worth of their arcs from 0 to 1. */
  hosts?: ReadonlyArray<{ body: BodySpec; worth: number }>;
  /** Lines of free flight where pickups help to find the way, best first. */
  paths?: ReadonlyArray<readonly Vec2[]>;
}

/**
 * Fills the stage up to `budget`, counting what the archetype already placed by hand. Fuel and scrap
 * go on harvest arcs around a few bodies, each body with its own kind, plus one short fuel line where
 * a good release leads. Snack pods, exotic matter, boost charges and hull plates are prizes: they
 * wait at the end of the innermost arcs only.
 */
export function sprinklePickups(
  rng: Rng,
  d: Draft,
  budget: Loot,
  options: SprinkleOptions = {},
): void {
  const { loot, pickups: t } = TABLES;
  const placed = lootTotals(d);
  const missing = (kind: ResourceKind): number => {
    const wanted = budget[kind] ?? 0;
    const left = wanted * (1 + rng.range(-loot.jitter, loot.jitter)) - (placed[kind] ?? 0);
    return left > loot.jitter * wanted ? left : 0;
  };

  const wanted = rng.int(...t.hosts);
  const orbiters = movers(d, rng);
  const centre = centreOf(d);
  const groups: HarvestArc[][] = [];
  const harvest = (host: BodySpec | undefined, worth = 1): void => {
    if (!host || groups.some(([arc]) => arc!.host === host)) return;
    const arcs = harvestArcs(d, rng, host, { least: options.least?.[host.id] ?? brink(host) });
    if (arcs.length) groups.push(arcs.map((arc) => ({ ...arc, weight: worth * arc.weight })));
  };
  // The hot middle joins in more often as the tier rises.
  const dive = rng.chance(lerp(...t.diveChance, d.tier));
  if (options.hosts) {
    for (const { body, worth } of options.hosts) harvest(body, worth);
  } else {
    if (dive) harvest(centre);
    for (const host of orbiters) if (groups.length < wanted) harvest(host);
    if (groups.length < wanted) harvest(centre);
  }

  const bulk: Loot = {};
  for (const kind of ['fuel', 'scrap'] as const) {
    const left = missing(kind);
    if (left > 0) bulk[kind] = left;
  }
  if (bulk.fuel) {
    const count = rng.int(...t.trailCount);
    const lines = options.paths
      ? options.paths.map((path) => pathSpots(d, path).slice(0, count))
      : orbiters.map((host) => releaseTrail(d, host, count));
    for (const line of lines) {
      if (line.length < t.trailCount[0]) continue;
      const part = groups.length ? t.trailShare * bulk.fuel : bulk.fuel;
      for (const spot of line) addPickup(d, 'fuel', part / line.length, spot);
      bulk.fuel -= part;
      break;
    }
  }
  const kinds = rng.shuffle((['fuel', 'scrap'] as const).filter((k) => (bulk[k] ?? 0) > 0));
  const alone = groups.length < kinds.length;
  const kindsOf = new Map<BodySpec, readonly ResourceKind[]>(
    groups.map(([arc], i) => [
      arc!.host,
      alone || kinds.length === 0 ? kinds : [kinds[i % kinds.length]!],
    ]),
  );
  fillArcs(d, groups.flat(), bulk, (arc) => kindsOf.get(arc.host)!);

  // Prizes, one per innermost arc in turn, each a step further round than the one before.
  const inner = groups.map(([arc]) => ({ arc: arc!, used: 0 }));
  if (inner.length === 0) return;
  let turn = 0;
  const prize = (kind: ResourceKind, amount: number): void => {
    const slot = inner[turn++ % inner.length]!;
    const { spots, beyond } = slot.arc;
    const step = beyond.angle0 - spots.at(-1)!.angle0;
    addPickup(d, kind, amount, { ...beyond, angle0: beyond.angle0 + step * slot.used++ });
  };
  for (const kind of ['snacks', 'exotic', 'boost'] as const) {
    // These come whole: never split, never more or fewer than the budget says.
    const amount = loot.piece[kind];
    const count = Math.round(((budget[kind] ?? 0) - (placed[kind] ?? 0)) / amount);
    for (let i = 0; i < count; i++) prize(kind, amount);
  }
  if (rng.chance(loot.hullChance) && !budget.hull) prize('hull', loot.hull);
}
