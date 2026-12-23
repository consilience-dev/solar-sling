/**
 * Building blocks shared by every archetype generator. Rules: 06-galaxy-and-systems.md section 3.
 *
 * Usual order: createDraft, addBody for each body, sizeToPar, aimBody, hazards, sprinklePickups, finish.
 */
import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId } from '@/contracts/galaxy';
import type {
  AnchorSpec,
  BodySpec,
  DockGoal,
  EntryLane,
  HeatZone,
  OrbitSpec,
  PaletteId,
  ScoopBand,
  StarVisual,
  StationVisual,
  SystemSpec,
} from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { atan2, atanh, clamp, lerp, PI, TAU, tanh, wrapPi } from '@/core';
import { orbitBeta, radialExtent } from './rails';
import { backdropFor } from './sky';
import { type PlanetClass, TABLES } from './tables';
import type { GenParams } from './types';
import { planetVisual, starVisual } from './visuals';

export { backdropFor, planetVisual, starVisual, TABLES };

/** A body before it has a place in the system. */
export type LooseBody = Omit<BodySpec, 'id' | 'parent' | 'orbit'>;

/** A system under construction. */
export interface Draft extends Omit<SystemSpec, 'entryLanes' | 'exitBearings' | 'codexKey'> {
  p: GenParams;
  /** Orbital sense shared by every body. */
  dir: 1 | -1;
  /** Where the centre lane runs when it must pass beside the middle. At 0 by default. */
  centreLane?: number;
}

/* ---------- draft ---------- */

export function createDraft(
  rng: Rng,
  p: GenParams,
  archetype: ArchetypeId,
  opts: {
    radius: number;
    /** @deprecated Has no effect: the sky depends on the node alone. Set `SKY.palettes` in sky.ts. */
    palette?: PaletteId;
    dir?: 1 | -1;
  },
): Draft {
  return {
    p,
    dir: opts.dir ?? (rng.chance(0.5) ? 1 : -1),
    version: TABLES.specVersion,
    nodeId: p.node.id,
    seed: p.node.seed,
    archetype,
    region: p.node.region,
    name: p.node.name,
    tier: p.node.tier,
    radius: opts.radius,
    bodies: [],
    fields: [],
    hazards: [],
    pickups: [],
    dock: null,
    backdrop: backdropFor(p.node),
    dwPar: p.dwPar,
  };
}

export function addBody(
  d: Pick<Draft, 'bodies'>,
  body: LooseBody,
  parent = -1,
  orbit: OrbitSpec | null = null,
): BodySpec {
  const placed: BodySpec = { ...body, id: d.bodies.length, parent, orbit };
  d.bodies.push(placed);
  return placed;
}

/** Pulls the rim in to just outside the outermost ring, so no stage has a wide empty border. */
export function fitStage(d: Draft, rng: Rng): void {
  const { rimMargin, smallest } = TABLES.stage;
  const reach = Math.max(
    ...d.bodies.map((b) => radialExtent(d.bodies, b.id).hi + (b.anchor?.ringRadius ?? b.radius)),
  );
  d.radius = Math.min(Math.max(reach + rimMargin, rng.range(...smallest)), d.radius);
}

export function finish(d: Draft): SystemSpec {
  const { p, dir: _dir, centreLane, ...rest } = d;
  // `boostFactor` is an optional field from contracts v7 on. The view draws the medal bar with it.
  const spec = { ...rest, boostFactor: p.node.boostFactor };
  return {
    ...spec,
    entryLanes: entryLanes(d.radius, centreLane),
    exitBearings: [...p.exitBearings],
    codexKey: d.archetype,
  };
}

export function entryLanes(radius: number, centre = 0): EntryLane[] {
  const offset = TABLES.stage.laneOffset * radius;
  return [
    { offset: -offset, label: 'port' },
    { offset: centre, label: 'centre' },
    { offset, label: 'starboard' },
  ];
}

/* ---------- names ---------- */

const PLANET_LETTERS = 'bcdefghijklmnop';
const MOON_NUMERALS = ['I', 'II', 'III', 'IV'];
/** Planets are lettered from b outward, as astronomers do. */
export const planetName = (system: string, index: number): string =>
  `${system} ${PLANET_LETTERS[index % PLANET_LETTERS.length]}`;
export const moonName = (planet: string, index: number): string =>
  `${planet} ${MOON_NUMERALS[index % MOON_NUMERALS.length]}`;
/** Stars of a multiple system: A, B, C. */
export const starName = (system: string, index: number): string => `${system} ${'ABCDEFGH'[index]}`;

/* ---------- bodies ---------- */

type AnchorKind = keyof typeof TABLES.anchor;

export function anchorFor(kind: AnchorKind, radius: number): AnchorSpec {
  const a = TABLES.anchor[kind];
  return {
    ringRadius: Math.max(a.ringFloor, a.ringPerRadius * radius),
    minRadius: Math.max(a.minPerRadius * radius, radius + a.minGap),
  };
}

const NO_EXTRAS = { heat: null, scoop: null, spin: null, decay: null, pulsation: null };

export interface StarOpts {
  name: string;
  radius: number;
  tempK: number;
  mass: number;
  lumClass?: StarVisual['lumClass'];
  activity?: number;
}

export function makeStar(rng: Rng, o: StarOpts): LooseBody {
  const lumClass = o.lumClass ?? 'dwarf';
  const big = lumClass === 'giant' || lumClass === 'supergiant';
  const cool = o.tempK < TABLES.star.sunlike.tempK[0];
  const zone = big ? TABLES.heat.giant : cool ? TABLES.heat.redDwarf : TABLES.heat.dwarf;
  const dim = lumClass === 'brownDwarf';
  return {
    ...NO_EXTRAS,
    kind: dim ? 'brownDwarf' : 'star',
    name: o.name,
    radius: o.radius,
    mass: o.mass,
    collide: dim ? 'bounce' : 'burn',
    damage: dim ? TABLES.damage.planet : TABLES.damage.star,
    anchor: anchorFor(big ? 'giantStar' : 'dwarfStar', o.radius),
    heat: dim ? null : { radius: zone.extent * o.radius, rate: zone.rate },
    visual: starVisual(rng, o.tempK, lumClass, o.activity),
  };
}

export const isGiant = (cls: PlanetClass): boolean => cls === 'gasGiant' || cls === 'iceGiant';

/** Gas giants give fuel, icy worlds snacks, ringed ones scrap. */
export function scoopFor(cls: PlanetClass, radius: number, ringed = false): ScoopBand | null {
  const s = TABLES.scoop;
  const band = { inner: radius + s.inner, outer: radius + s.outer };
  if (isGiant(cls)) return { ...band, resource: 'fuel', rate: s.fuelRate };
  if (cls === 'ice') return { ...band, resource: 'snacks', rate: s.snackRate };
  if (ringed) return { ...band, resource: 'scrap', rate: s.scrapRate };
  return null;
}

export interface PlanetOpts {
  name: string;
  class: PlanetClass;
  /** Drawn from the class's range when omitted. */
  radius?: number;
}

export function makePlanet(rng: Rng, o: PlanetOpts): LooseBody {
  const giant = isGiant(o.class);
  const t = TABLES.planet;
  const radius = o.radius ?? rng.range(...(giant ? t.giantRadius : t.rockyRadius));
  const visual = planetVisual(rng, o.class);
  return {
    ...NO_EXTRAS,
    kind: 'planet',
    name: o.name,
    radius,
    mass: giant ? t.giantMass : t.rockyMass,
    collide: 'bounce',
    damage: TABLES.damage.planet,
    anchor: anchorFor('planet', radius),
    scoop: scoopFor(o.class, radius, visual.rings !== null),
    visual,
  };
}

/** A dwarf planet or big asteroid. */
export function makeAsteroid(rng: Rng, name: string, radius: number): LooseBody {
  const t = TABLES.planet;
  return {
    ...NO_EXTRAS,
    kind: 'asteroid',
    name,
    radius,
    mass: t.rockyMass * radius,
    collide: 'bounce',
    damage: TABLES.damage.planet,
    anchor: anchorFor('planet', radius),
    visual: { type: 'asteroid', seed: rng.int(0, 0x7fffffff), tint: rng.pick(t.asteroidTints) },
  };
}

/** Adds a moon inside the planet's anchor ring. Call it before sizeToPar, which also scales moons. */
export function addMoon(d: Draft, rng: Rng, planet: BodySpec, index: number, a: number): BodySpec {
  const t = TABLES.planet;
  const moon = makePlanet(rng, {
    name: moonName(planet.name, index),
    class: rng.pick(['rocky', 'ice'] as const),
    radius: rng.range(...t.moonRadius),
  });
  const beta = planet.orbit
    ? orbitBeta(planet.orbit) * rng.range(...TABLES.speed.moonShare)
    : TABLES.speed.moonShare[0];
  return addBody(
    d,
    {
      ...moon,
      kind: 'moon',
      mass: t.rockyMass * moon.radius,
      anchor: anchorFor('moon', moon.radius),
    },
    planet.id,
    circular(a, beta, rng.range(0, TAU), d.dir),
  );
}

export interface CompactOpts {
  name: string;
  mass: number;
  /** Horizon radius, black holes only. */
  horizon?: number;
  /** 0 to 1 spin, black holes only. */
  spin?: number;
  spinSense?: 1 | -1;
  disk?: boolean;
  jets?: boolean;
  tempK?: number;
  beams?: boolean;
  beamHalfAngle?: number;
  magnetar?: boolean;
}

export function makeCompact(
  rng: Rng,
  kind: 'whiteDwarf' | 'neutronStar' | 'blackHole',
  o: CompactOpts,
): LooseBody {
  const c = TABLES.compact;
  const sense = o.spinSense ?? 1;
  const base = { ...NO_EXTRAS, kind, name: o.name, mass: o.mass };
  if (kind === 'whiteDwarf') {
    return {
      ...base,
      radius: c.whiteDwarfRadius,
      collide: 'burn',
      damage: TABLES.damage.star,
      anchor: anchorFor(kind, c.whiteDwarfRadius),
      heat: { ...TABLES.heat.whiteDwarf },
      visual: starVisual(rng, o.tempK ?? 14000, 'whiteDwarf'),
    };
  }
  if (kind === 'neutronStar') {
    return {
      ...base,
      radius: c.neutronStarRadius,
      collide: 'burn',
      damage: TABLES.damage.star,
      anchor: anchorFor(kind, c.neutronStarRadius),
      heat: { ...TABLES.heat.neutronStar },
      spin: { zoneRadius: c.neutronSpinZone, rate: c.neutronSpinRate, sense },
      visual: {
        type: 'neutronStar',
        beams: o.beams ?? true,
        beamHalfAngle: o.beamHalfAngle ?? 0.1,
        magnetar: o.magnetar ?? false,
        seed: rng.u32(),
      },
    };
  }
  const horizon = o.horizon ?? 6;
  const spin = o.spin ?? 0.7;
  const disk = o.disk ?? true;
  const heat: HeatZone | null = disk
    ? { radius: c.holeDiskOuter * horizon, rate: c.holeDiskHeat }
    : null;
  return {
    ...base,
    radius: horizon,
    collide: 'horizon',
    damage: 0,
    anchor: anchorFor(kind, horizon),
    heat,
    spin: { zoneRadius: c.holeSpinZone * horizon, rate: c.holeSpinRate * spin, sense },
    decay: { iscoRadius: c.holeIsco * horizon, rate: c.holeDecayRate },
    visual: {
      type: 'blackHole',
      horizonRadius: horizon,
      disk: disk
        ? {
            inner: c.holeDiskInner * horizon,
            outer: c.holeDiskOuter * horizon,
            tempK: o.tempK ?? c.holeDiskTempK,
          }
        : null,
      spin,
      jets: o.jets ?? false,
      seed: rng.u32(),
    },
  };
}

export function makeStation(rng: Rng, name: string, style: StationVisual['style']): LooseBody {
  const { radius } = TABLES.dock;
  return {
    ...NO_EXTRAS,
    kind: 'station',
    name,
    radius,
    mass: 0,
    collide: 'none',
    damage: 0,
    anchor: anchorFor('station', radius),
    visual: { type: 'station', style, seed: rng.u32() },
  };
}

export interface PairOpts {
  separation: number;
  /** Mass of the second body over the first. */
  massRatio: number;
  /** Relative speed of the two. sizeToPar rescales it. */
  relBeta: number;
  /** Direction of the first body from the barycentre at t = 0. */
  angle: number;
  /** Body the pair circles, see makeBarycentre. The origin when omitted. */
  parent?: number;
}

/**
 * Two bodies opposite each other on circles around their barycentre, the heavier one closer in.
 * sizeToPar keeps them in step. To aim one afterwards, use aimPair.
 */
export function addPair(
  d: Draft,
  first: LooseBody,
  second: LooseBody,
  o: PairOpts,
): [BodySpec, BodySpec] {
  const share = o.massRatio / (1 + o.massRatio);
  const place = (body: LooseBody, part: number, angle: number) =>
    addBody(d, body, o.parent ?? -1, circular(part * o.separation, part * o.relBeta, angle, d.dir));
  return [place(first, share, o.angle), place(second, 1 - share, o.angle + PI)];
}

/** Shifts the phase of `follower` so that it is opposite `leader` again. */
export function aimPair(leader: BodySpec, follower: BodySpec): void {
  follower.orbit!.meanAnomaly0 = wrapPi(leader.orbit!.meanAnomaly0 + PI);
}

/**
 * An inert marker for a point that has no body of its own: the centre of a pair that orbits something
 * else, or of a field. It cannot be hit or anchored to. The renderer shows a small beacon.
 */
export function makeBarycentre(rng: Rng, name: string): LooseBody {
  return { ...makeStation(rng, name, 'beacon'), radius: TABLES.barycentreRadius, anchor: null };
}

/** Docking goal around a station. Outposts match speeds by themselves, so any speed will do. */
export function dockGoal(station: BodySpec, maxRelBeta = 1): DockGoal {
  const { holdSeconds } = TABLES.dock;
  return { body: station.id, radius: station.anchor!.ringRadius, maxRelBeta, holdSeconds };
}

/* ---------- orbits ---------- */

/** Kepler: speed at distance `a`, given the speed at `a1`. */
export const keplerBeta = (beta1: number, a1: number, a: number): number =>
  beta1 * Math.sqrt(a1 / a);
/** Seconds per revolution at speed `beta` on a circle of radius `a`. */
export const periodFor = (a: number, beta: number): number => (TAU * a) / (beta * C_SU);

/** Circular orbit that starts at `angle` (rad from +x). */
export function circular(a: number, beta: number, angle: number, dir: 1 | -1): OrbitSpec {
  return {
    a,
    e: 0,
    argPeri: 0,
    meanAnomaly0: wrapPi(dir * angle),
    period: periodFor(a, beta),
    dir,
  };
}

export interface OrbitSlots {
  /** Nothing may reach inside this distance, for example the star's anchor ring. */
  inner: number;
  outer: number;
  count: number;
  /** Clear space between neighbouring rings. */
  minGap: number;
  /** Anchor ring radius per orbit, inside out. The last one repeats. */
  rings?: number[];
  /** Share of the free space to use: 0 packs tightly, 1 spreads to `outer`. */
  spread?: number;
}

/**
 * Orbit radii, inside out, whose anchor rings never touch. Returns fewer than `count` when they do
 * not all fit, dropping the outermost.
 */
export function placeOrbits(rng: Rng, o: OrbitSlots): number[] {
  const ringOf = (i: number) => o.rings?.[Math.min(i, o.rings.length - 1)] ?? 0;
  let count = 0;
  let used = 0;
  while (count < o.count) {
    const need = 2 * ringOf(count) + o.minGap;
    if (o.inner + used + need > o.outer) break;
    used += need;
    count++;
  }
  const free = (o.outer - o.inner - used) * (o.spread ?? 1);
  // One extra weight leaves some of the free space outside the last orbit.
  const weights = Array.from({ length: count + 1 }, () => rng.range(0.3, 1));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const orbits: number[] = [];
  let edge = o.inner;
  for (let i = 0; i < count; i++) {
    edge += o.minGap + (free * weights[i]!) / total;
    orbits.push(edge + ringOf(i));
    edge += 2 * ringOf(i);
  }
  return orbits;
}

/** Sum of rapidities the fastest bodies should offer for this stage. */
export const gainTarget = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, TABLES.speed.gainShare * p.dwPar * p.node.boostFactor);
/** The gain a player at par makes here. Chains are measured in it. */
export const gainUnit = (p: GenParams): number =>
  Math.max(TABLES.speed.leastTarget, p.dwPar * p.node.boostFactor);

/**
 * Scales every orbital speed by one factor, so Kepler ratios survive, until the four fastest
 * anchorable bodies' rapidities add up to `target`. Bodies that hit the speed cap stay there.
 * Returns the sum reached, which is below `target` only when everything is capped.
 */
export function sizeToPar(bodies: BodySpec[], target: number): number {
  const base = bodies.map((b) => (b.orbit ? orbitBeta(b.orbit) : 0));
  const speeds = new Array<number>(bodies.length).fill(0);
  const cap = TABLES.speed.maxBeta;
  const apply = (k: number): number => {
    const own = new Array<number>(bodies.length).fill(0);
    const mean = new Array<number>(bodies.length).fill(0);
    for (const b of bodies) {
      const e = b.orbit?.e ?? 0;
      const peak = Math.sqrt((1 + e) / (1 - e));
      const carried = b.parent >= 0 ? own[b.parent]! : 0;
      const beta = Math.max(0, Math.min(k * base[b.id]!, (cap - carried) / peak));
      speeds[b.id] = beta;
      own[b.id] = carried + beta * peak;
      const parentMean = b.parent >= 0 ? mean[b.parent]! : 0;
      mean[b.id] = Math.sqrt(parentMean * parentMean + beta * beta);
    }
    return bodies
      .filter((b) => b.anchor)
      .map((b) => atanh(mean[b.id]!))
      .sort((x, y) => y - x)
      .slice(0, TABLES.speed.parBodies)
      .reduce((sum, w) => sum + w, 0);
  };
  if (!base.some((b) => b > 0)) return 0;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20 && apply(hi) < target; i++) hi *= 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (apply(mid) < target) lo = mid;
    else hi = mid;
  }
  const reached = apply(hi);
  const before = bodies.map((b) => b.orbit?.period ?? 0);
  for (const b of bodies) {
    if (b.orbit) b.orbit.period = periodFor(b.orbit.a, speeds[b.id]!);
  }
  // Partners on a shared orbit must stay opposite each other, even when only one hits the cap.
  for (const b of bodies) {
    if (!b.orbit) continue;
    for (const c of bodies) {
      const paired = c.orbit && c.parent === b.parent && c.id !== b.id;
      if (paired && Math.abs(before[c.id]! / before[b.id]! - 1) < 1e-9) {
        b.orbit.period = Math.max(b.orbit.period, c.orbit!.period);
      }
    }
  }
  return reached;
}

/** Shifts a circular orbit's phase so that the body is at `angle` at time `t`. Use it after sizeToPar. */
export function aimBody(body: BodySpec, angle: number, t: number): void {
  const o = body.orbit;
  if (!o) return;
  o.meanAnomaly0 = wrapPi(o.dir * (angle - o.argPeri) - (TAU * t) / o.period);
}

/** Par rapidity on entry for a node, from its tier. */
export const parEntryW = (p: Pick<GenParams, 'balance' | 'node'>): number =>
  lerp(p.balance.run.startW, p.balance.run.endParW, p.node.tier);

/** Seconds until a ship entering at par has flown `distance` su. */
export const parTime = (p: GenParams, distance: number): number =>
  distance / (C_SU * tanh(parEntryW(p)));

/** Seconds until a ship at par that flies the lane at `x` reaches height `y`. */
export const laneTime = (d: Draft, x: number, y: number): number =>
  parTime(d.p, Math.sqrt(d.radius * d.radius - x * x) + y);

/**
 * Times a body so that a ship at par in the lane at `x` runs into its anchor ring, a little off centre.
 * `side` picks whether the body passes to the right (+1) or left (-1) of the ship.
 */
export function aimAtLane(d: Draft, rng: Rng, body: BodySpec, x: number, side: 1 | -1): void {
  const ring = body.anchor!.ringRadius;
  const a = body.orbit!.a;
  const target = clamp(x + side * rng.range(...TABLES.aim.offset) * ring, -a, a);
  const y = -Math.sqrt(a * a - target * target);
  aimBody(body, atan2(y, target), laneTime(d, x, y));
}

/**
 * Lines up a swing in both outer lanes for a ship at par: one planet on the side where bodies come
 * toward the ship and one on the side where they run coreward. That is the basic gain: meet one
 * head-on, leave with the other.
 */
export function aimFirstSwings(d: Draft, rng: Rng): void {
  const lane = TABLES.stage.laneOffset * d.radius;
  const inReach = (b: BodySpec) =>
    b.orbit!.a > lane - TABLES.aim.offset[0] * b.anchor!.ringRadius ? 0 : 1;
  const [meet, leave] = d.bodies
    .filter((b) => (b.kind === 'planet' || b.kind === 'station') && b.orbit && b.anchor)
    .sort(
      (a, b) =>
        inReach(a) - inReach(b) || Math.abs(a.orbit!.a - lane) - Math.abs(b.orbit!.a - lane),
    );
  const side = () => (rng.chance(0.5) ? 1 : -1);
  // West is where bodies fall rimward when everything turns counter-clockwise.
  if (meet) aimAtLane(d, rng, meet, -d.dir * lane, side());
  if (leave) aimAtLane(d, rng, leave, d.dir * lane, side());
}

/** Climate-appropriate planet class for an orbit, by distance in stellar radii. */
export function classForOrbit(rng: Rng, a: number, starRadius: number): PlanetClass {
  const { hot, warm, cool } = TABLES.planet.zones;
  const x = a / starRadius;
  if (x < hot) return rng.pick(['lava', 'rocky', 'desert'] as const);
  if (x < warm) return rng.pick(['terran', 'ocean', 'desert', 'rocky'] as const);
  if (x < cool) return rng.pick(['terran', 'ice', 'rocky', 'ocean'] as const);
  return rng.pick(['ice', 'ice', 'rocky'] as const);
}
