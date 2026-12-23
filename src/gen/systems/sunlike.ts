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
import { lerp, makeRng, TAU } from '@/core';
import { type Cast, castChains, chainPickups } from './cast';
import { passBeside } from './chains';
import { type CheckOptions, chainFallback, turnUntilSurvivable } from './checks';
import {
  addBody,
  aimFirstSwings,
  circular,
  createDraft,
  type Draft,
  dockGoal,
  finish,
  gainTarget,
  keplerBeta,
  makePlanet,
  makeStar,
  makeStation,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  /** At tier 0 and tier 1, each with some spread: high tiers are tighter. */
  stageRadius: { calm: 485, tight: 455, spread: 22 },
  /** Clear space between the star's ring and the lowest chain body's. */
  starGap: 4,
  cast: { planet: 5, giant: 2, asteroid: 3, comet: 2, wreck: 1 } satisfies Cast,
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
  fallback: {
    radius: 600,
    starRadius: 20,
    tempK: 5700,
    /** Everything stays inside the outer lanes at 0.45 R = 270 su, so those are always safe. */
    orbits: [74, 132, 190, 250] as const,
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
  // The widest free lane between neighbouring rings, the star's included.
  const first = planets.reduce((low, o) => (o.orbit!.a < low.orbit!.a ? o : low));
  const inside = star.anchor!.ringRadius;
  const room = first.orbit!.a - first.anchor!.ringRadius - inside;
  let best = { r: inside + room / 2, room };
  for (let i = 1; i < planets.length; i++) {
    const from = planets[i - 1]!.orbit!.a + planets[i - 1]!.anchor!.ringRadius;
    const to = planets[i]!.orbit!.a - planets[i]!.anchor!.ringRadius;
    if (to - from > best.room) best = { r: (from + to) / 2, room: to - from };
  }
  if (best.room < 2 * (b.halfWidth + b.clearance)) return;
  const inner = first.orbit!;
  const clumps = rng.int(...b.clumps);
  const start = rng.range(0, TAU);
  const rocks = [];
  for (let c = 0; c < clumps; c++) {
    const centre = start + (TAU * c) / clumps;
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

  const chains = castChains(d, rng, {
    least: star.anchor!.ringRadius + TUNING.starGap,
    cast: TUNING.cast,
  });
  if (!chains) return fallbackSunlike(p, look);
  if (look.station) {
    const last = chains.outer.at(-1)!;
    Object.assign(last, makeStation(rng, look.station.name, look.station.style));
    d.dock = dockGoal(last);
  }
  if (tier > TUNING.belt.fromTier && rng.chance(TUNING.belt.chance)) addBelt(d, rng, star);
  chainPickups(rng, d, chains, lootBudget(p));
  return finish(d);
}

export const fallbackSunlike = (p: GenParams, look: Look = PLAIN): SystemSpec =>
  turnUntilSurvivable(p, (turn) => fixedSunlike(p, look, turn));

function fixedSunlike(p: GenParams, look: Look, turn: number): SystemSpec {
  const f = TUNING.fallback;
  const rng = makeRng(p.node.seed);
  const d = createDraft(rng, p, look.id, { radius: f.radius, palette: look.palette, dir: 1 });
  addBody(
    d,
    makeStar(rng, { name: d.name, radius: f.starRadius, tempK: look.tempK ?? f.tempK, mass: 1 }),
  );
  f.orbits.forEach((a, i) => {
    const orbit = circular(a, keplerBeta(TUNING.beta1, f.orbits[0], a), f.angles[i]! + turn, d.dir);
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
  passBeside(d);
  sizeToPar(d.bodies, gainTarget(p));
  aimFirstSwings(d, rng);
  sprinklePickups(rng, d, lootBudget(p));
  return finish(d);
}

const CHECKS: CheckOptions = { idleShipLives: true };

export const sunlike: ArchetypeDef = {
  id: 'sunlike',
  checks: CHECKS,
  generate: (rng, p) => generateSunlike(rng, p),
  fallback: (p) =>
    chainFallback(
      p,
      CHECKS,
      (rng) => generateSunlike(rng, p),
      () => fallbackSunlike(p),
    ),
};

/** A playable placeholder: a Sun-like system in this archetype's colours. */
export const stubOf = (look: Look): ArchetypeDef => ({
  id: look.id,
  isPlaceholder: true,
  generate: (rng, p) => generateSunlike(rng, p, look),
  fallback: (p) => fallbackSunlike(p, look),
});
