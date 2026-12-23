import type { Rng } from '@/contracts/core-api';
import type { Pulsation, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import { type Cast, castChains } from './cast';
import { addBody, createDraft, finish, makeStar } from './kit';
import {
  firstWithRoom,
  fixedPlanets,
  type LitArcs,
  litArcs,
  type PlanetPlan,
  parLoot,
  spreadLoot,
  windStrength,
} from './kit-g4';
import { addPickup, fillArcs, lootBudget } from './pickups';
import type { ArchetypeDef, GenParams } from './types';

/** Distances marked "radii" are in stellar radii. */
const TUNING = {
  /** The stage reaches this far beyond the hot gas. */
  room: [355, 385] as const,
  /** Star size: a random draw that leans larger as the tier rises. */
  starRadius: [70, 115] as const,
  tierLean: 0.35,
  supergiantFrom: 98,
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
  /** Radii: the chains keep out of here, whatever the star does. The inner one just skims the light. */
  nearest: 1.65,
  /** Frozen worlds and comets that thaw as the star swells. */
  cast: { planet: 4, comet: 4, giant: 2, asteroid: 2 } satisfies Cast,
  classes: ['ice', 'rocky', 'desert', 'ocean'] as const,
  beta1: 0.1,
};

interface Layout {
  stage: number;
  starRadius: number;
  tempK: number;
  windCost: number;
  pulse: Pulsation | null;
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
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
  const size = lerp(rng.float(), 1, t.tierLean * tier);
  const starRadius = lerp(...t.starRadius, size);
  const pulses = rng.chance(t.pulse.chance) || tier > t.pulse.alwaysAbove;
  return {
    stage: t.nearest * starRadius + rng.range(...t.room),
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
  };
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec | null {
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
  const chains = l.planets
    ? null
    : castChains(d, rng, { least: t.nearest * r, cast: t.cast, classes: t.classes });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1);
  else if (!chains) return null;
  const budget = lootBudget(p);
  const { inner, outer } = litArcs(d, rng, p, star, t.skim);
  fillArcs(d, [inner, outer], { fuel: t.skimShare.fuel * parLoot(budget, 'fuel') }, () => ['fuel']);
  addPickup(d, 'snacks', t.skimShare.snacks * parLoot(budget, 'snacks'), inner.beyond);
  spreadLoot(rng, d, chains, budget, [star]);
  return finish(d);
}

const fallback = (p: GenParams): SystemSpec => build(makeRng(p.node.seed), p, FALLBACK)!;

/**
 * A star that fills the middle of the stage. It gives no speed, only a long warm skim through its
 * outer gas that fills the tank. The chains bend around it, over frozen worlds.
 */
export const redGiant: ArchetypeDef = {
  id: 'redGiant',
  generate: (rng, p) => firstWithRoom(() => build(rng, p, roll(rng, p))) ?? fallback(p),
  fallback,
};
