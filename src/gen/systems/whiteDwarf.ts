import type { Rng } from '@/contracts/core-api';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { C_SU } from '@/contracts/units';
import { clamp, lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  addPair,
  createDraft,
  type Draft,
  finish,
  gainTarget,
  keplerBeta,
  makeCompact,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  starName,
  TABLES,
} from './kit';
import {
  addBelt,
  addPlanet,
  aimLanes,
  handArc,
  limitPair,
  NO_ARCS,
  type PlanetPlan,
  parLoot,
  planetRing,
  rockRing,
  rollPlanetRadius,
  safeOffset,
} from './kit-g4';
import { addPickup, fillArcs, type Loot, lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

const TUNING = {
  stage: [430, 500] as const,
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
  planets: [1, 2] as const,
  /** One survivor reaches the outer entry lanes. A second one hugs the dwarf: farthest it may go. */
  closeOrbit: 120,
  minGap: [14, 7] as const,
  beta1: 0.25,
  companion: {
    chance: 0.35,
    separation: [60, 110] as const,
    radius: [9, 24] as const,
    ringGap: 3,
    /** Mass of the companion over the dwarf's: the more, the wider and faster the dwarf swings. */
    massRatio: [1.4, 2.4] as const,
    /** Speed of the two relative to each other, against a planet's beta1. */
    beta: 0.6,
    maxDwarfBeta: 0.45,
    tempK: [3000, 6800] as const,
    mass: [0.3, 1.3] as const,
    /** Planets of a pair start this many separations out. */
    nearestPlanet: 1.7,
  },
};

interface Layout {
  stage: number;
  tempK: number;
  companion: { radius: number; separation: number; massRatio: number; angle: number } | null;
  planets: PlanetPlan[];
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 207 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 460,
  tempK: 14000,
  companion: null,
  planets: [
    { class: 'rocky', radius: 3, a: 85, angle: 2.7 },
    { class: 'desert', radius: 3.2, a: 196, angle: -0.5 },
  ],
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const c = t.companion;
  const stage = rng.range(...t.stage);
  const dwarfRing = TABLES.anchor.whiteDwarf.ringFloor;
  let companion: Layout['companion'] = null;
  let inner = dwarfRing;
  if (rng.chance(c.chance)) {
    const separation = rng.range(...c.separation);
    const perRadius = TABLES.anchor.dwarfStar.ringPerRadius;
    const widest = clamp((separation - dwarfRing - c.ringGap) / perRadius, ...c.radius);
    const radius = rng.range(c.radius[0], widest);
    const massRatio = rng.range(...c.massRatio);
    companion = { radius, separation, massRatio, angle: rng.range(0, TAU) };
    inner = Math.max(
      c.nearestPlanet * separation,
      (massRatio * separation) / (1 + massRatio) + dwarfRing,
      separation / (1 + massRatio) + perRadius * radius,
    );
  }
  const bodies = Array.from({ length: rng.int(...t.planets) }, () => {
    const cls = rng.pick(['rocky', 'lava', 'desert', 'ice', 'gasGiant'] as const);
    return { class: cls, radius: rollPlanetRadius(rng, cls) };
  });
  const rings = bodies.map((b) => planetRing(b.radius));
  const minGap = lerp(...t.minGap, p.node.tier);
  const far = TABLES.stage.laneOffset * stage - safeOffset(rng, bodies.at(-1)!.radius);
  let orbits: number[];
  if (companion) {
    const outer = stage - TABLES.stage.rimMargin;
    orbits = placeOrbits(rng, { inner, outer, count: bodies.length, minGap, rings, spread: 0.6 });
    const last = orbits.length - 1;
    orbits[last] = Math.max(orbits[last]!, far);
  } else {
    const near = { inner, outer: t.closeOrbit, count: bodies.length - 1, minGap, rings };
    orbits = [...placeOrbits(rng, near), far];
  }
  return {
    stage,
    tempK: rng.range(...t.tempK),
    companion,
    planets: orbits.map((a, i) => ({ ...bodies[i]!, a, angle: rng.range(0, TAU) })),
  };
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

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec {
  const t = TUNING;
  const c = t.companion;
  const d = createDraft(rng, p, 'whiteDwarf', { radius: l.stage, dir: l.dir });
  const name = l.companion ? starName(d.name, 1) : d.name;
  const loose = makeCompact(rng, 'whiteDwarf', { name, mass: t.mass, tempK: l.tempK });
  let dwarf: BodySpec;
  if (l.companion) {
    const { radius, separation, massRatio, angle } = l.companion;
    const size = (radius - c.radius[0]) / (c.radius[1] - c.radius[0]);
    const star = makeStar(rng, {
      name: starName(d.name, 0),
      radius,
      tempK: lerp(...c.tempK, size),
      mass: lerp(...c.mass, size),
    });
    const pair = addPair(d, loose, star, { separation, massRatio, relBeta: c.beta, angle });
    dwarf = pair[0];
  } else {
    dwarf = addBody(d, loose);
  }
  l.planets.forEach((plan, i) => {
    const beta = keplerBeta(t.beta1, l.planets[0]!.a, plan.a);
    addPlanet(d, rng, plan, planetName(d.name, i), beta);
  });
  sizeToPar(d.bodies, gainTarget(p));
  if (l.companion) limitPair(d.bodies.slice(0, 2), c.maxDwarfBeta);
  aimLanes(d, rng);
  const budget = lootBudget(p);
  addRubble(d, rng, dwarf, budget);
  sprinklePickups(rng, d, budget, { least: { [dwarf.id]: NO_ARCS } });
  return finish(d);
}

/**
 * The tightest, quickest swing in the galaxy around a star the size of a planet, with rings of rubble
 * in the way. When the dwarf has a companion it moves fast, and then the dwarf itself is the prize.
 */
export const whiteDwarf: ArchetypeDef = {
  id: 'whiteDwarf',
  generate: (rng, p) => build(rng, p, roll(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FALLBACK),
};
