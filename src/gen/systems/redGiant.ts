import type { Rng } from '@/contracts/core-api';
import type { Pulsation, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import {
  addBody,
  createDraft,
  finish,
  fitStage,
  gainTarget,
  keplerBeta,
  makeStar,
  placeOrbits,
  planetName,
  sizeToPar,
  TABLES,
} from './kit';
import {
  addPlanet,
  aimLanes,
  type LitArcs,
  litArcs,
  NO_ARCS,
  type PlanetPlan,
  parLoot,
  planetRing,
  rollPlanetRadius,
  windStrength,
} from './kit-g4';
import { addPickup, fillArcs, lootBudget, sprinklePickups } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/** Distances marked "radii" are in stellar radii. */
const TUNING = {
  stage: [600, 700] as const,
  /** However few planets there are, the stage never shrinks below this. */
  smallest: [600, 660] as const,
  /** Star size: a random draw that leans larger as the tier rises. */
  starRadius: [70, 180] as const,
  tierLean: 0.35,
  supergiantFrom: 130,
  tempK: [3200, 4500] as const,
  mass: [1, 8] as const,
  activity: 0.6,
  /** Radii. Cooler light than a dwarf's, so a skim is warm rather than deadly. Rate at tier 0 and 1. */
  heat: { extent: 1.6, rate: [0.35, 0.55] as const },
  /** Radii. */
  scoop: { inner: 1.15, outer: 1.55, rate: 6 },
  /** Radii, and the rapidity a radial crossing at par speed costs. */
  wind: { extent: 3, cost: [0.03, 0.06] as const },
  pulse: {
    chance: 0.4,
    alwaysAbove: 0.6,
    amplitude: [0.08, 0.12] as const,
    period: [6, 9] as const,
  },
  /** Fuel in the outer gas, with a snack pod at the end of the richer inner arc. */
  skim: {
    at: [1.38, 1.46],
    weight: [1, 0.6],
    pieces: 7,
    span: 1.3,
    turn: 0.4,
    dare: 0.75,
  } satisfies LitArcs,
  /** Share of the stage's fuel and snacks that waits in the gas. */
  skimShare: { fuel: 0.65, snacks: 0.6 },
  planets: [2, 3] as const,
  /** Radii: planets keep out of here, whatever the star does. */
  nearestOrbit: 2.2,
  minGap: [14, 6] as const,
  beta1: 0.1,
};

interface Layout {
  stage: number;
  starRadius: number;
  tempK: number;
  windCost: number;
  pulse: Pulsation | null;
  planets: PlanetPlan[];
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 270 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 600,
  starRadius: 90,
  tempK: 3700,
  windCost: 0.04,
  pulse: { period: 8, amplitude: 0.08, phase0: 0 },
  planets: [
    { class: 'ice', radius: 3.2, a: 200, angle: 2.8 },
    { class: 'gasGiant', radius: 6, a: 258, angle: -0.4 },
  ],
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const stage = rng.range(...t.stage);
  const size = lerp(rng.float(), 1, t.tierLean * tier);
  const starRadius = lerp(...t.starRadius, size);
  const pulses = rng.chance(t.pulse.chance) || tier > t.pulse.alwaysAbove;
  const bodies = Array.from({ length: rng.int(...t.planets) }, (_, i) => {
    const cls = i === 0 ? 'ice' : rng.pick(['gasGiant', 'iceGiant', 'ice', 'rocky'] as const);
    return { class: cls, radius: rollPlanetRadius(rng, cls) };
  });
  const rings = bodies.map((b) => planetRing(b.radius));
  const orbits = placeOrbits(rng, {
    inner: t.nearestOrbit * starRadius - rings[0]!,
    outer: stage - TABLES.stage.rimMargin,
    count: bodies.length,
    minGap: lerp(...t.minGap, tier),
    rings,
  });
  return {
    stage,
    starRadius,
    tempK: lerp(...t.tempK, 1 - size) + rng.range(-1, 1),
    windCost: lerp(...t.wind.cost, rng.float()),
    pulse: pulses
      ? {
          period: rng.range(...t.pulse.period),
          amplitude: lerp(...t.pulse.amplitude, tier),
          phase0: rng.range(0, TAU),
        }
      : null,
    planets: orbits.map((a, i) => ({ ...bodies[i]!, a, angle: rng.range(0, TAU) })),
  };
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec {
  const t = TUNING;
  const r = l.starRadius;
  const d = createDraft(rng, p, 'redGiant', { radius: l.stage, dir: l.dir });
  const star = addBody(d, {
    ...makeStar(rng, {
      name: d.name,
      radius: r,
      tempK: l.tempK,
      mass: lerp(...t.mass, r / t.starRadius[1]),
      lumClass: r > t.supergiantFrom ? 'supergiant' : 'giant',
      activity: t.activity,
    }),
    heat: { radius: t.heat.extent * r, rate: lerp(...t.heat.rate, p.node.tier) },
    scoop: {
      inner: t.scoop.inner * r,
      outer: t.scoop.outer * r,
      resource: 'fuel',
      rate: t.scoop.rate,
    },
    pulsation: l.pulse,
  });
  const windEnd = t.wind.extent * r;
  d.fields.push({
    kind: 'wind',
    body: star.id,
    strength: windStrength(p, l.windCost, r, windEnd),
    radius: windEnd,
  });
  l.planets.forEach((plan, i) => {
    const beta = keplerBeta(t.beta1, l.planets[0]!.a, plan.a);
    addPlanet(d, rng, plan, planetName(d.name, i), beta);
  });
  if (l !== FALLBACK) {
    fitStage(d, rng);
    d.radius = Math.max(d.radius, Math.min(l.stage, rng.range(...t.smallest)));
  }
  sizeToPar(d.bodies, gainTarget(p));
  aimLanes(d, rng);
  const budget = lootBudget(p);
  const { inner, outer } = litArcs(d, rng, p, star, t.skim);
  fillArcs(d, [inner, outer], { fuel: t.skimShare.fuel * parLoot(budget, 'fuel') }, () => ['fuel']);
  addPickup(d, 'snacks', t.skimShare.snacks * parLoot(budget, 'snacks'), inner.beyond);
  sprinklePickups(rng, d, budget, { least: { [star.id]: NO_ARCS } });
  return finish(d);
}

/**
 * A star that fills the middle of the stage. It gives no speed, only a long warm skim through its
 * outer gas that fills the tank. The speed is out on the slow planets.
 */
export const redGiant: ArchetypeDef = {
  id: 'redGiant',
  generate: (rng, p) => build(rng, p, roll(rng, p)),
  fallback: (p) => build(makeRng(p.node.seed), p, FALLBACK),
};
