import type { Rng } from '@/contracts/core-api';
import type { ResourceKind } from '@/contracts/run';
import type { BodySpec, PickupSpec, SystemSpec } from '@/contracts/system';
import { SHIP_RADIUS_SU } from '@/contracts/units';
import { atan2, clamp, hypot, lerp, PI, TAU } from '@/core';
import type { Draft } from './kit';
import { radialExtent } from './rails';
import { TABLES } from './tables';
import type { GenParams } from './types';

export type Loot = Partial<Record<ResourceKind, number>>;
type Spot = Pick<PickupSpec, 'body' | 'r' | 'angle0' | 'angVel'>;

/** Par loot of a stage: the base income plus a bonus on what the map advertises. */
export function lootBudget(p: GenParams): Loot {
  const { loot } = TABLES;
  const rich = (kind: ResourceKind) => (p.node.preview.loot.includes(kind) ? loot.richMul : 1);
  const budget: Loot = {
    fuel: p.balance.par.parFuelIncome * rich('fuel'),
    snacks: p.balance.par.parSnackIncome * rich('snacks'),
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

/** True when a planet's whole ring stays out of a body that sits at the centre. */
const clearOf = (planet: BodySpec, centre: BodySpec): boolean =>
  planet.orbit!.a - planet.anchor!.ringRadius > centre.radius;

const orbiters = (d: Draft): BodySpec[] =>
  d.bodies.filter((b) => b.anchor && b.orbit && b.kind === 'planet');

/**
 * Where a well-timed swing around this planet sends the ship: a line running coreward from the side
 * of the system where bodies move coreward (east when everything turns counter-clockwise).
 */
function releaseTrail(d: Draft, planet: BodySpec, count: number): Spot[] {
  const t = TABLES.pickups;
  const x = d.dir * (planet.orbit!.a + t.trailOffset * planet.anchor!.ringRadius);
  return trailSpots(x, t.trailStart, t.trailStep, 2 * count)
    .filter((spot) => staysClear(d, spot.r))
    .slice(0, count);
}

/** An arc that travels with the planet and ends where the ship should let go to fly coreward. */
function swingArc(d: Draft, rng: Rng, planet: BodySpec, count: number): Spot[] {
  const t = TABLES.pickups;
  const ring = planet.anchor!.ringRadius;
  const least = planet.radius + SHIP_RADIUS_SU + t.clearance;
  const r = clamp(rng.range(...t.swingRadius) * ring, least, ring);
  const letGo = d.dir > 0 ? 0 : PI;
  return pickupArc(planet.id, r, letGo - d.dir * t.swingSpan, d.dir * t.swingSpan, count);
}

/** Circling the central body close in, where it is hot. */
function dive(d: Draft, rng: Rng, count: number): Spot[] {
  const t = TABLES.pickups;
  const centre = d.bodies.find((b) => !b.orbit && b.parent < 0 && b.anchor) ?? d.bodies[0]!;
  const least = Math.max(centre.radius + SHIP_RADIUS_SU + t.clearance, centre.anchor!.minRadius);
  let r = Math.max(least, rng.range(...t.diveRadius) * centre.radius);
  // A planet may skim the star at that height: go around outside its path.
  if (!centre.orbit) while (!staysClear(d, r) && r < d.radius) r += t.clearance;
  return pickupArc(
    centre.id,
    r,
    rng.range(0, TAU),
    (TAU * (count - 1)) / count,
    count,
    d.dir * t.diveSpin,
  );
}

/**
 * Fills the stage up to `budget`, counting what the archetype already placed by hand. Fuel marks the
 * release lines, scrap marks the swings, snacks and rarities move into the heat as the tier rises.
 */
export function sprinklePickups(rng: Rng, d: Draft, budget: Loot): void {
  const { loot, pickups: t } = TABLES;
  const placed = lootTotals(d);
  const planets = rng.shuffle(orbiters(d));
  // Moving stars are worth leaving too.
  const movers = d.bodies.filter(
    (b) => b.orbit && b.anchor && b.parent < 0 && b.kind !== 'station',
  );
  const near = rng.shuffle(movers.filter((b) => b.orbit!.a < t.trailReach * d.radius));
  const trailHosts = near.length ? near : planets;
  const isRoomy = (b: BodySpec): boolean =>
    d.bodies.every((o) => o.parent !== b.id && (o.orbit || clearOf(b, o)));
  const moonless = planets.filter(isRoomy);
  let nextTrail = 0;
  let nextSwing = 0;

  const trail = (count: number): Spot[] => {
    for (let i = 0; i < trailHosts.length; i++) {
      const spots = releaseTrail(d, trailHosts[nextTrail++ % trailHosts.length]!, count);
      if (spots.length >= Math.min(count, t.arcCount[0])) return spots;
    }
    return [];
  };
  const swing = (count: number): Spot[] =>
    moonless.length ? swingArc(d, rng, moonless[nextSwing++ % moonless.length]!, count) : [];
  const risky = () => rng.chance(lerp(...t.diveChance, d.tier));

  const put = (kind: ResourceKind, places: Array<(n: number) => Spot[]>, groups: number): void => {
    const wanted = budget[kind] ?? 0;
    const missing = wanted * (1 + rng.range(-loot.jitter, loot.jitter)) - (placed[kind] ?? 0);
    if (missing <= loot.jitter * wanted) return;
    const count = Math.max(1, Math.round(missing / loot.piece[kind] / groups));
    const spots: Spot[] = [];
    for (let g = 0; g < groups; g++) {
      for (const place of places) {
        const found = place(count);
        spots.push(...found);
        if (found.length) break;
      }
    }
    const whole = kind === 'exotic' || kind === 'boost' || kind === 'hull';
    const amount = whole ? loot.piece[kind] : missing / spots.length;
    for (const spot of spots) addPickup(d, kind, amount, spot);
  };

  const around = (n: number) => dive(d, rng, n);
  put('fuel', [trail, swing, around], 1);
  put('scrap', [swing, trail, around], 2);
  put('snacks', risky() ? [around] : [swing, trail, around], 1);
  put('exotic', [around], 1);
  put('boost', risky() ? [around] : [trail, swing, around], 1);
  if (rng.chance(loot.hullChance) && !budget.hull) {
    addPickup(d, 'hull', loot.hull, around(1)[0]!);
  }
}
