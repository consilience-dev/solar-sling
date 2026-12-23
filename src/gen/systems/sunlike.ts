import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId } from '@/contracts/galaxy';
import type {
  BodySpec,
  HazardSpec,
  OrbitSpec,
  PaletteId,
  StationVisual,
  SystemSpec,
} from '@/contracts/system';
import { lerp, makeRng, PI, TAU } from '@/core';
import {
  addBody,
  addMoon,
  aimBody,
  anchorFor,
  circular,
  classForOrbit,
  createDraft,
  type Draft,
  dockGoal,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  makeStation,
  parTime,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import type { PlanetClass } from './tables';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  planets: [4, 7] as const,
  /** Largest stage radius at tier 0 and tier 1, each with some spread: high tiers are tighter. */
  stageRadius: { calm: 560, tight: 500, spread: 50 },
  /** Clear space between anchor rings at tier 0 and tier 1. */
  minGap: [9, 4] as const,
  /** Orbits use this share of the free space at tier 0 and tier 1. */
  spread: [0.95, 0.7] as const,
  moons: [1, 2] as const,
  /** Any speed works here: sizeToPar rescales it. */
  beta1: 0.15,
  belt: {
    fromTier: 0.4,
    chance: 0.6,
    /** Half-width of the belt, and the clear space it needs on both sides. */
    halfWidth: 4,
    clearance: 3,
    rockRadius: [0.9, 1.7] as const,
    clumps: [3, 5] as const,
    rocksPerClump: [6, 10] as const,
    /** Angular length of a clump, rad. */
    clumpSpan: 0.55,
  },
  /** Where the first two good swings wait for a ship at par: a planet to meet head-on, one to leave with. */
  aim: { meet: 1.05, leave: 0.15, jitter: 0.25 },
  fallback: {
    radius: 600,
    starRadius: 20,
    tempK: 5700,
    /** Everything stays inside the outer lanes at 0.45 R = 270 su, so those are always safe. */
    orbits: [78, 116, 154, 212] as const,
    classes: ['lava', 'terran', 'desert', 'gasGiant'] as const,
    radii: [2.6, 3.2, 3, 6] as const,
    angles: [2.6, -0.6, 3.6, 0.2] as const,
  },
};

/** How the stub archetypes dress up a Sun-like system until their own generator lands. */
export interface Look {
  id: ArchetypeId;
  palette?: PaletteId;
  tempK?: number;
  /** Puts a docking station on the outermost orbit instead of a planet. */
  station?: { name: string; style: StationVisual['style'] };
}
const PLAIN: Look = { id: 'sunlike' };

function addBelt(d: Draft, rng: Rng, star: BodySpec): void {
  const b = TUNING.belt;
  const planets = d.bodies.filter((o) => o.parent < 0 && o.orbit);
  // The widest free lane between neighbouring rings.
  let best = { r: 0, room: 0 };
  for (let i = 1; i < planets.length; i++) {
    const from = planets[i - 1]!.orbit!.a + planets[i - 1]!.anchor!.ringRadius;
    const to = planets[i]!.orbit!.a - planets[i]!.anchor!.ringRadius;
    if (to - from > best.room) best = { r: (from + to) / 2, room: to - from };
  }
  if (best.room < 2 * (b.halfWidth + b.clearance)) return;
  const inner = planets[0]!.orbit!;
  const clumps = rng.int(...b.clumps);
  const first = rng.range(0, TAU);
  const rocks = [];
  for (let c = 0; c < clumps; c++) {
    const centre = first + (TAU * c) / clumps;
    for (let i = rng.int(...b.rocksPerClump); i > 0; i--) {
      rocks.push({
        r: best.r + rng.range(-b.halfWidth, b.halfWidth),
        angle0: centre + rng.range(-0.5, 0.5) * b.clumpSpan,
        radius: rng.range(...b.rockRadius),
      });
    }
  }
  const ratio = best.r / inner.a;
  const belt: HazardSpec = {
    kind: 'belt',
    body: star.id,
    rRef: best.r,
    angVelRef: TAU / (inner.period * ratio * Math.sqrt(ratio)),
    dir: d.dir,
    damage: 1,
    rocks,
  };
  d.hazards.push(belt);
}

function addStation(
  d: Draft,
  rng: Rng,
  station: NonNullable<Look['station']>,
  orbit: OrbitSpec,
): BodySpec {
  const body = addBody(d, makeStation(rng, station.name, station.style), -1, orbit);
  d.dock = dockGoal(body);
  return body;
}

export function generateSunlike(rng: Rng, p: GenParams, look: Look = PLAIN): SystemSpec {
  const { tier } = p.node;
  const s = TUNING.stageRadius;
  const d = createDraft(rng, p, look.id, {
    radius: lerp(s.calm, s.tight, tier) + rng.range(-s.spread, s.spread),
    palette: look.palette,
  });

  const size = rng.float();
  const t = TABLES.star.sunlike;
  const star = addBody(
    d,
    makeStar(rng, {
      name: d.name,
      radius: lerp(...t.radius, size),
      tempK: look.tempK ?? lerp(...t.tempK, size),
      mass: lerp(...t.mass, size),
    }),
  );

  // Rocky worlds inside, giants outside.
  const count = rng.int(...TUNING.planets);
  const giants = count >= 6 ? 2 : rng.int(1, 2);
  const radii = Array.from({ length: count }, (_, i) =>
    rng.range(...(i < count - giants ? TABLES.planet.rockyRadius : TABLES.planet.giantRadius)),
  );
  const orbits = placeOrbits(rng, {
    inner: star.anchor!.ringRadius,
    outer: d.radius - TABLES.stage.rimMargin,
    count,
    minGap: lerp(...TUNING.minGap, tier),
    spread: lerp(...TUNING.spread, tier),
    rings: radii.map(
      (r, i) => anchorFor(i < count - giants ? 'planet' : 'giantPlanet', r).ringRadius,
    ),
  });
  const planets = orbits.map((a, i) => {
    const orbit = circular(a, keplerBeta(TUNING.beta1, orbits[0]!, a), rng.range(0, TAU), d.dir);
    if (look.station && i === orbits.length - 1) return addStation(d, rng, look.station, orbit);
    const cls: PlanetClass =
      i < count - giants
        ? classForOrbit(rng, a, star.radius)
        : rng.pick(['gasGiant', 'gasGiant', 'iceGiant'] as const);
    return addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: cls, radius: radii[i]! }),
      -1,
      orbit,
    );
  });

  const host = planets.findLast(
    (b) => b.kind === 'planet' && b.anchor!.ringRadius > TABLES.anchor.planet.ringFloor * 1.5,
  );
  if (host) {
    const moons = rng.int(...TUNING.moons);
    const [near, far] = TABLES.planet.moonOrbit;
    const ring = host.anchor!.ringRadius;
    for (let i = 0; i < moons; i++) {
      const share = moons === 1 ? rng.range(near, far) : i === 0 ? near : far;
      addMoon(d, rng, host, i, share * ring);
    }
  }

  fitStage(d);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng, p);
  if (tier > TUNING.belt.fromTier && rng.chance(TUNING.belt.chance)) addBelt(d, rng, star);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

/**
 * Puts one planet on the side where bodies come toward the ship, just as a ship at par gets there, and
 * another on the side where they run coreward a little later. That is the basic gain: meet one head-on,
 * leave with the other.
 */
export function aimFirstSwings(d: Draft, rng: Rng, p: GenParams): void {
  const lane = TABLES.stage.laneOffset * d.radius;
  const planets = d.bodies.filter((b) => b.kind === 'planet' && b.orbit);
  const byLane = (b: BodySpec) => Math.abs(b.orbit!.a - lane * 1.1);
  const [meet, leave] = [...planets].sort((a, b) => byLane(a) - byLane(b));
  const { aim } = TUNING;
  const wobble = () => rng.range(-aim.jitter, aim.jitter);
  // Written for a counter-clockwise system: west is where bodies fall rimward. Mirrored otherwise.
  const mirror = (angle: number) => (d.dir > 0 ? angle : PI - angle);
  const entryY = Math.sqrt(d.radius * d.radius - lane * lane);
  if (meet) aimBody(meet, mirror(PI + aim.meet * 0.3 + wobble()), parTime(p, entryY));
  if (leave) aimBody(leave, mirror(-aim.leave + wobble()), parTime(p, entryY + 2 * lane));
}

export function fallbackSunlike(p: GenParams, look: Look = PLAIN): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, look.id, { radius: f.radius, palette: look.palette, dir: 1 });
  addBody(
    d,
    makeStar(rng, { name: d.name, radius: f.starRadius, tempK: look.tempK ?? f.tempK, mass: 1 }),
  );
  f.orbits.forEach((a, i) => {
    const orbit = circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]!, d.dir);
    if (look.station && i === f.orbits.length - 1) {
      addStation(d, rng, look.station, orbit);
      return;
    }
    addBody(
      d,
      makePlanet(rng, { name: planetName(d.name, i), class: f.classes[i]!, radius: f.radii[i]! }),
      -1,
      orbit,
    );
  });
  sizeToPar(d.bodies, gainTarget(p));
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

export const sunlike: ArchetypeDef = {
  id: 'sunlike',
  generate: (rng, p) => generateSunlike(rng, p),
  fallback: (p) => fallbackSunlike(p),
};

/** A playable placeholder: a Sun-like system in this archetype's colours. */
export const stubOf = (look: Look): ArchetypeDef => ({
  id: look.id,
  generate: (rng, p) => generateSunlike(rng, p, look),
  fallback: (p) => fallbackSunlike(p, look),
});
