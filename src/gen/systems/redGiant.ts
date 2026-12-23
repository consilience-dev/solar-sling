import type { Rng } from '@/contracts/core-api';
import type { OrbitSpec, Pulsation, SystemSpec } from '@/contracts/system';
import { lerp, makeRng, TAU } from '@/core';
import { type Cast, castBody } from './cast';
import { type ChainSlot, type Chains, layChains } from './chains';
import {
  addBody,
  createDraft,
  type Draft,
  finish,
  type LooseBody,
  makeCompact,
  makePlanet,
  makeStar,
  planetName,
  starName,
} from './kit';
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
import { addPickup, fillArcs, type HarvestArc, lootBudget } from './pickups';
import type { PlanetClass, Range } from './tables';
import type { ArchetypeDef, GenParams } from './types';

/** Distances marked "radii" are in stellar radii. */
const TUNING = {
  /** The stage reaches this far beyond the hot gas. */
  room: [325, 380] as const,
  /** Star size: a random draw that leans larger as the tier rises. */
  starRadius: [76, 120] as const,
  tierLean: 0.35,
  supergiantFrom: 104,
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
  /** What the swelling star has reached. `ember` is the body nearest to it, the end of the dive. */
  scenes: {
    /** Moons and planets that thaw one after the other. */
    thaw: { often: 3, ember: 'lava', cast: { planet: 7, comet: 2, asteroid: 1 } },
    /** The far cloud of comets falls in and boils off. */
    comets: { often: 2, ember: 'desert', cast: { comet: 7, asteroid: 2, planet: 1 } },
    /** Its giants survive, and people have left: only their beacons still call. */
    giants: { often: 2, ember: 'lava', cast: { giant: 6, planet: 2, wreck: 3 } },
    /** A symbiotic pair, like Mira: a small hot dwarf lives off the giant's wind. */
    companion: { often: 2, ember: 'whiteDwarf', cast: { asteroid: 4, planet: 4, comet: 2 } },
  } satisfies Record<string, Scene>,
  /**
   * Everything turns so that the outer chain starts at the port lane, the one a ship is given by
   * default. From the other side the way round so large a star is long, and few beginners would make it.
   */
  dir: -1 as const,
  /** Bodies in the two chains: a long way round the limb of the star, an even split, a long detour. */
  shapes: [
    { outer: [4, 4], inner: [4, 6] },
    { outer: [4, 5], inner: [4, 5] },
    { outer: [5, 6], inner: [3, 4] },
  ] satisfies Array<{ outer: Range; inner: Range }>,
  /** Worlds by climate: `upTo` is the share of the way from the hot gas to the rim. */
  climate: [
    { upTo: 0.35, classes: ['desert', 'ocean'] },
    { upTo: 0.62, classes: ['ocean', 'ocean', 'ice'] },
    { upTo: 1, classes: ['ice', 'ice', 'rocky'] },
  ] satisfies Array<{ upTo: number; classes: PlanetClass[] }>,
  ember: { radius: [2.6, 3.4] as const, tempK: [20000, 60000] as const, mass: 0.6 },
  /** What the chains offer together, in units of par, at tier 0 and 1. A fast ship gets less out of a swing. */
  gain: [2.9, 3.6] as const,
  /** Seconds until a ship at par leaves the deepest link, and how far round the gas it arrives, rad. */
  dive: { arrive: 9, lead: 0.5 },
  beta1: 0.1,
};

interface Scene {
  /** How often it turns up, relative to the others. */
  often: number;
  ember: PlanetClass | 'whiteDwarf';
  cast: Cast;
}

interface Layout {
  stage: number;
  starRadius: number;
  tempK: number;
  windCost: number;
  pulse: Pulsation | null;
  scene: Scene;
  shape: { outer: Range; inner: Range };
  /** Only the fallback names its planets. Everything else gets chains. */
  planets?: PlanetPlan[];
  dir: 1 | -1;
}

/** Everything stays inside the outer lanes at 0.45 R = 270 su, so both are always safe. */
const FALLBACK: Layout = {
  stage: 600,
  starRadius: 90,
  tempK: 3700,
  windCost: 0.04,
  pulse: { period: 8, amplitude: 0.08, phase0: 0 },
  scene: TUNING.scenes.thaw,
  shape: TUNING.shapes[1]!,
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
    scene: pickScene(rng),
    shape: rng.pick(t.shapes),
    dir: t.dir,
  };
}

function pickScene(rng: Rng): Scene {
  const scenes: Scene[] = Object.values(TUNING.scenes);
  return rng.pick(scenes.flatMap((s) => Array<Scene>(s.often).fill(s)));
}

/** The nearest body is the ember. Further out it gets colder, until everything is still frozen. */
function world(d: Draft, rng: Rng, slot: ChainSlot, scene: Scene, near: number): LooseBody {
  const { climate, ember } = TUNING;
  if (slot.index === 0) {
    if (scene.ember !== 'whiteDwarf') {
      const name = planetName(d.name, 0);
      return makePlanet(rng, { name, class: scene.ember, radius: rng.range(...ember.radius) });
    }
    const tempK = rng.range(...ember.tempK);
    return makeCompact(rng, 'whiteDwarf', { name: starName(d.name, 1), mass: ember.mass, tempK });
  }
  const far = (slot.a - near) / (d.radius - near);
  const zone = climate.find((z) => far < z.upTo) ?? climate.at(-1)!;
  return castBody(d, rng, slot, scene.cast, zone.classes);
}

/** Where a body on a circular orbit is after `t` seconds, rad. The inverse of `aimBody`. */
const angleAt = (o: OrbitSpec, t: number): number =>
  o.argPeri + o.dir * (o.meanAnomaly0 + (TAU * t) / o.period);

/** Turns the arcs in the gas so that a ship from the deepest link of the dive flies into the first. */
function faceDive(d: Draft, chains: Chains, arcs: { inner: HarvestArc; outer: HarvestArc }): void {
  const { arrive, lead } = TUNING.dive;
  const deepest = chains.inner.reduce((low, b) => (b.orbit!.a < low.orbit!.a ? b : low));
  const turn = angleAt(deepest.orbit!, arrive) + d.dir * lead - arcs.outer.spots[0]!.angle0;
  for (const spot of [arcs.inner, arcs.outer].flatMap((a) => [...a.spots, a.beyond])) {
    spot.angle0 += turn;
  }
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
    : layChains(d, rng, {
        ...l.shape,
        least: t.nearest * r,
        gain: lerp(...t.gain, p.node.tier),
        make: (slot) => world(d, rng, slot, l.scene, t.nearest * r),
      });
  if (l.planets) fixedPlanets(d, rng, l.planets, t.beta1);
  else if (!chains) return null;
  const budget = lootBudget(p);
  const arcs = litArcs(d, rng, p, star, t.skim);
  const { inner, outer } = arcs;
  if (chains) faceDive(d, chains, arcs);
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
