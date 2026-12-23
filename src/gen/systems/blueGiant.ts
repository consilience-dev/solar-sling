import type { Rng } from '@/contracts/core-api';
import type { BeltRock, BodySpec, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import { type Cast, castChains } from './cast';
import type { ChainOptions } from './chains';
import {
  addBody,
  addPair,
  anchorFor,
  createDraft,
  type Draft,
  finish,
  type LooseBody,
  makeBarycentre,
  makeStar,
  starName,
  TABLES,
} from './kit';
import {
  addBelt,
  betaAt,
  firstWithRoom,
  fixedPlanets,
  gainBeside,
  type LitArcs,
  litArcs,
  type PlanetPlan,
  pairSpeed,
  parLoot,
  rockRing,
  spreadLoot,
  windStrength,
} from './kit-g4';
import { addPickup, fillArcs, lootBudget } from './pickups';
import { radialExtent } from './rails';
import type { Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

/** Distances marked "radii" are in stellar radii. */
const TUNING = {
  /** The stage reaches this far beyond the belt. */
  room: { single: [330, 370], pair: [325, 360] } satisfies Record<string, Range>,
  /** Swollen giants light up half the stage. Wolf-Rayet stars are small and hot, and blow far harder. */
  kinds: {
    giant: { radius: [47, 57], tempK: [20000, 33000], wind: { extent: 3.6, cost: [0.07, 0.11] } },
    wolfRayet: {
      radius: [40, 47],
      tempK: [32000, 40000],
      wind: { extent: 5, cost: [0.13, 0.18] },
    },
  } satisfies Record<string, Kind>,
  wolfRayetChance: 0.45,
  /** Smallest and largest star of any kind. */
  starRadius: [40, 57] as const,
  mass: [15, 60] as const,
  activity: 0.75,
  /** Radii. Rate at tier 0 and tier 1. */
  heat: { extent: 3, rate: [0.35, 0.55] as const },
  /** Radii. Inside the heat: a charge costs a scorching. */
  scoop: { inner: 1.6, outer: 2.6, rate: 0.12 },
  /** Fuel in the light, where the boost refills, with a snack pod at the end of the inner arc. */
  dive: {
    at: [1.8, 2.05],
    weight: [1, 0.6],
    pieces: 6,
    span: 1.6,
    turn: 0.5,
    dare: 0.8,
  } satisfies LitArcs,
  /** Share of the stage's fuel and snacks on those arcs. */
  diveShare: { fuel: 0.5, snacks: 0.6 },
  /** Radii, and rad/s: where exotic matter drifts in the wind. */
  exotic: { at: [1.9, 2.9] as const, spin: 0.12 },
  pair: {
    chance: 0.3,
    separation: [180, 200] as const,
    /** Mass of the second star over the first. */
    massRatio: [0.75, 1] as const,
    /** Clear space between the two anchor rings. */
    ringGap: 3,
    /** What the quicker star carries, in units of par, and the speed it never passes. */
    share: 0.5,
    maxBeta: 0.4,
    /** Their heat zones overlap, so each brings only this share. */
    heatShare: 0.6,
  },
  /** Clear space between the heat and the outer entry lanes. */
  laneMargin: 4,
  /** Each system has one kind of victim: scorched worlds, boost hunters, bare rubble, or giants losing their air. */
  casts: [
    { planet: 6, asteroid: 1, wreck: 1 },
    { wreck: 6, asteroid: 3, planet: 1 },
    { asteroid: 6, comet: 3, planet: 1 },
    { giant: 6, planet: 3, asteroid: 1 },
  ] satisfies Cast[],
  classes: ['lava', 'desert', 'rocky'] as const,
  /** A deep dive toward the light, or a long way round the rim. Few links, so that each one pays. */
  shapes: [
    { outer: [4, 4], inner: [4, 4], extraGain: 0.6 },
    { outer: [5, 5], inner: [3, 3], extraGain: 0.6 },
    { outer: [4, 4], inner: [3, 3], extraGain: 0.45 },
  ] satisfies Shape[],
  /** Two stars are links themselves. */
  pairShape: { outer: [3, 4], inner: [3, 3], extraGain: 1.35 } satisfies Shape,
  beta1: 0.12,
  belt: {
    /** Rocks at tier 0 and tier 1. */
    rocks: [8, 18] as const,
    /** An even ring, swarms with wide openings, or the pinwheel that a Wolf-Rayet wind winds up. */
    forms: {
      ring: { halfWidth: 5 },
      swarms: { halfWidth: 6, count: [2, 3] as const, fill: 0.45 },
      pinwheel: { halfWidth: 12, arms: 2, turn: 2.2 },
    },
    rockRadius: [1, 2] as const,
    jitter: 0.45,
    /** Clear space to the heat zone and to the nearest anchor ring. */
    clearance: 5,
  },
};

interface Kind {
  radius: Range;
  tempK: Range;
  /** Radii, and the rapidity a radial crossing at par speed costs. */
  wind: { extent: number; cost: Range };
}
interface Shape extends Pick<ChainOptions, 'outer' | 'inner'> {
  /** On top of what chains give elsewhere, in units of par. More links share it, so they need more. */
  extraGain: number;
}
type BeltForm = keyof typeof TUNING.belt.forms;

interface BlueStar {
  radius: number;
  tempK: number;
  lumClass: keyof typeof TUNING.kinds;
  windCost: number;
}

interface Layout {
  stage: number;
  /** One star, or two of a pair. */
  stars: BlueStar[];
  separation: number;
  massRatio: number;
  pairAngle: number;
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
  /** Rocks in the belt, and its distance from the centre. */
  belt: { r: number; count: number; form: BeltForm };
  dir?: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 288 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 640,
  stars: [{ radius: 42, tempK: 24000, lumClass: 'giant', windCost: 0.09 }],
  separation: 0,
  massRatio: 1,
  pairAngle: 0,
  planets: [
    { class: 'rocky', radius: 3, a: 165, angle: 2.8 },
    { class: 'iceGiant', radius: 5.5, a: 275, angle: -0.5 },
  ],
  belt: { r: 220, count: 8, form: 'ring' },
  dir: 1,
};

function roll(rng: Rng, p: GenParams): Layout {
  const t = TUNING;
  const { tier } = p.node;
  const paired = rng.chance(t.pair.chance);
  const separation = paired ? rng.range(...t.pair.separation) : 0;
  const massRatio = paired ? rng.range(...t.pair.massRatio) : 1;
  const [small, large] = t.starRadius;
  // Two stars must fit their rings into the space between them.
  const widest = Math.min(
    large,
    (separation - t.pair.ringGap) / 2 / TABLES.anchor.dwarfStar.ringPerRadius,
  );
  const stars = Array.from({ length: paired ? 2 : 1 }, (): BlueStar => {
    const lumClass = rng.chance(t.wolfRayetChance) ? 'wolfRayet' : 'giant';
    const kind = t.kinds[lumClass];
    return {
      radius: paired ? rng.range(small, widest) : rng.range(...kind.radius),
      tempK: rng.range(...kind.tempK),
      lumClass,
      windCost: rng.range(...kind.wind.cost),
    };
  });
  // The lighter star is the second one, so it swings wider.
  const wobble = separation / (1 + massRatio);
  const hot = wobble + t.heat.extent * Math.max(...stars.map((s) => s.radius));
  const { forms, clearance, rocks } = t.belt;
  const blown = stars.some((s) => s.lumClass === 'wolfRayet');
  const form = rng.pick(['ring', 'swarms', blown ? 'pinwheel' : 'swarms'] as const);
  const { halfWidth } = forms[form];
  const beltRoom = 2 * (halfWidth + clearance);

  return {
    // The outer lanes stay out of the light, or no lane would be safe.
    stage: Math.max(
      hot + beltRoom + rng.range(...(paired ? t.room.pair : t.room.single)),
      (hot + t.laneMargin) / TABLES.stage.laneOffset,
    ),
    stars,
    separation,
    massRatio,
    pairAngle: rng.range(0, TAU),
    belt: {
      r: hot + beltRoom / 2,
      count: Math.round(lerp(...rocks, tier)),
      form,
    },
  };
}

function blueStar(
  d: Draft,
  rng: Rng,
  { windCost: _, ...star }: BlueStar,
  name: string,
  heatShare = 1,
): LooseBody {
  const t = TUNING;
  const { radius } = star;
  const share = (radius - t.starRadius[0]) / (t.starRadius[1] - t.starRadius[0]);
  return {
    ...makeStar(rng, { name, ...star, mass: lerp(...t.mass, share), activity: t.activity }),
    // The wide ring of a dwarf, so that a swing can run inside the boost band.
    anchor: anchorFor('dwarfStar', radius),
    heat: { radius: t.heat.extent * radius, rate: heatShare * lerp(...t.heat.rate, d.tier) },
    scoop: {
      inner: t.scoop.inner * radius,
      outer: t.scoop.outer * radius,
      resource: 'boost',
      rate: t.scoop.rate,
    },
  };
}

/** Rocks between the light and the chains. The three forms ask for three ways through. */
function beltRocks(rng: Rng, d: Draft, { r, count, form }: Layout['belt']): BeltRock[] {
  const { forms, jitter, rockRadius } = TUNING.belt;
  const ring = { r, count, jitter, radius: rockRadius, halfWidth: forms[form].halfWidth };
  if (form === 'ring') return rockRing(rng, ring);
  if (form === 'swarms') {
    const { count: some, fill } = forms.swarms;
    const sector = TAU / rng.int(...some);
    // Squeezes an even ring into the first part of each sector.
    return rockRing(rng, ring).map((rock) => {
      const into = rock.angle0 % sector;
      return { ...rock, angle0: rock.angle0 - into * (1 - fill) };
    });
  }
  const { halfWidth, arms, turn } = forms.pinwheel;
  const first = rng.range(0, TAU);
  return Array.from({ length: count }, (_, i) => {
    // The further out, the longer ago it was blown off, so the arms trail.
    const out = i / (count - 1);
    return {
      r: r + halfWidth * (2 * out - 1),
      angle0: first + (TAU * (i % arms)) / arms - d.dir * turn * out,
      radius: rng.range(...rockRadius),
    };
  });
}

function build(rng: Rng, p: GenParams, l: Layout): SystemSpec | null {
  const t = TUNING;
  const d = createDraft(rng, p, 'blueGiant', { radius: l.stage, dir: l.dir });
  let stars: BodySpec[];
  let centre: BodySpec;
  if (l.stars.length === 1) {
    centre = addBody(d, blueStar(d, rng, l.stars[0]!, d.name));
    stars = [centre];
  } else {
    const [a, b] = l.stars.map((s, i) =>
      blueStar(d, rng, s, starName(d.name, i), t.pair.heatShare),
    );
    stars = addPair(d, a!, b!, {
      separation: l.separation,
      massRatio: l.massRatio,
      relBeta: pairSpeed(p, t.pair.share, l.massRatio, t.pair.maxBeta),
      angle: l.pairAngle,
    });
    centre = addBody(d, makeBarycentre(rng, `${d.name} AB buoy`));
  }
  const { extraGain, ...lengths } = stars.length > 1 ? t.pairShape : rng.pick(t.shapes);
  const chains = l.planets
    ? null
    : castChains(d, rng, {
        least: l.belt.r + t.belt.forms[l.belt.form].halfWidth + t.belt.clearance,
        cast: rng.pick(t.casts),
        classes: t.classes,
        gain: gainBeside(p, stars) + extraGain,
        ...lengths,
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1);
  else if (!chains) return null;

  stars.forEach((star, i) => {
    const { lumClass, windCost } = l.stars[i]!;
    const end = Math.min(
      t.kinds[lumClass].wind.extent * star.radius,
      d.radius - radialExtent(d.bodies, star.id).hi,
    );
    d.fields.push({
      kind: 'wind',
      body: star.id,
      // Two winds blow at once in a pair, so each brings half.
      strength: windStrength(p, windCost / stars.length, star.radius, end),
      radius: end,
    });
  });

  {
    const guide = chains ? chains.gates[0]! : d.bodies.find((b) => b.kind === 'planet')!;
    addBelt(d, centre, l.belt.r, betaAt(l.belt.r, guide), beltRocks(rng, d, l.belt));
  }

  const budget = lootBudget(p);
  const exotic = parLoot(budget, 'exotic');
  const host = rng.pick(stars);
  if (exotic > 0) {
    addPickup(d, 'exotic', exotic, {
      body: host.id,
      r: rng.range(...t.exotic.at) * host.radius,
      angle0: rng.range(0, TAU),
      angVel: d.dir * t.exotic.spin,
    });
  }
  const { inner, outer } = litArcs(d, rng, p, host, t.dive);
  fillArcs(d, [inner, outer], { fuel: t.diveShare.fuel * parLoot(budget, 'fuel') }, () => ['fuel']);
  addPickup(d, 'snacks', t.diveShare.snacks * parLoot(budget, 'snacks'), inner.beyond);
  // The rest waits along the chains, in the cold.
  spreadLoot(rng, d, chains, budget, stars);
  return finish(d);
}

const fallback = (p: GenParams): SystemSpec => build(makeRng(p.node.seed), p, FALLBACK)!;

/**
 * One or two fierce stars. Boost charges refill in the light close in, exactly where the hull cooks,
 * and the wind shoves the ship back out. The chains run far out, beyond a belt of rocks.
 */
export const blueGiant: ArchetypeDef = {
  id: 'blueGiant',
  generate: (rng, p) => firstWithRoom(() => build(rng, p, roll(rng, p))) ?? fallback(p),
  fallback,
};
