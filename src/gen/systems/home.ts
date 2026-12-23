/**
 * The scripted first stage: the same chains in every run, only names, star and sky follow the node seed.
 * It is laid with the ordinary chain kit from a fixed seed. The one exception is the second body of the
 * inner chain, whose ring is far wider than usual, so that a first release at almost any time finds it.
 */

import type { Rng } from '@/contracts/core-api';
import type { MapNode } from '@/contracts/galaxy';
import type { BodySpec, SystemSpec } from '@/contracts/system';
import { derive, makeRng } from '@/core';
import { type ChainSlot, layChains } from './chains';
import {
  addBody,
  createDraft,
  type Draft,
  finish,
  type LooseBody,
  makeAsteroid,
  makePlanet,
  makeStar,
  planetName,
} from './kit';
import { lootBudget, sprinklePickups } from './pickups';
import { fallbackSunlike } from './sunlike';
import type { PlanetClass, Range } from './tables';
import type { GenContext, GenParams } from './types';

interface Part {
  class: PlanetClass | 'asteroid';
  radius: number;
}

const TUNING = {
  radius: 480,
  star: { radius: 18, tempK: 5800 },
  /**
   * Found by flying 2,400 seeds in the real sim, tutorial included. It is among the widest for the window in
   * which letting go of the first body leads to the second (0.6 s), the loot there takes some seconds of
   * reeling to reach, and a ship that does nothing crosses unharmed on every lane. Search again after changing
   * anything above or in TABLES.chain: the tests of this stage and of the tutorial fail when the layout no
   * longer teaches.
   */
  layoutSeed: 1294,
  /** The gates, the shell of the wide ring with room on both sides, and everything below it. */
  bands: [
    [354, 464],
    [284, 334],
    [44, 258],
  ] satisfies Range[],
  /**
   * The centre lane passes the star's heat (35 su) on the side where the chain goes, so that a ship that does
   * nothing crosses the rings of the first two bodies. The tutorial counts on that.
   */
  beside: -39,
  /** The second body is far away but its ring is wide, which makes up for a steeper way in. */
  firstOff: 0.8,
  /** Anchor ring of the second body of the lesson, su. */
  wideRing: 46,
  /** What the bodies are, innermost first. */
  cast: [
    { class: 'lava', radius: 2.4 },
    { class: 'rocky', radius: 2.6 },
    { class: 'desert', radius: 2.8 },
    { class: 'terran', radius: 3.2 },
    { class: 'asteroid', radius: 2 },
    { class: 'ocean', radius: 3 },
    { class: 'gasGiant', radius: 5.2 },
    { class: 'desert', radius: 3 },
    { class: 'terran', radius: 3.2 },
    { class: 'ice', radius: 1.8 },
    { class: 'ocean', radius: 3 },
    { class: 'asteroid', radius: 2.2 },
    { class: 'rocky', radius: 2.8 },
  ] satisfies Part[],
  /** Worth of the harvest arcs on the middle gate and the first two bodies of the inner chain. */
  arcs: [0.6, 1, 1],
};

function makePart(d: Draft, rng: Rng, slot: ChainSlot): LooseBody {
  const part: Part = TUNING.cast[slot.index % TUNING.cast.length]!;
  const name = planetName(d.name, slot.index);
  return part.class === 'asteroid'
    ? makeAsteroid(rng, name, part.radius)
    : makePlanet(rng, { name, class: part.class, radius: part.radius });
}

export function homeSystem(node: MapNode, ctx: GenContext): SystemSpec {
  // Every run enters here at the start speed, whatever tier the map gives the node.
  const p: GenParams = { ...ctx, node: { ...node, tier: 0 }, attempt: ctx.attempt ?? 0 };
  const cosmetic = makeRng(node.seed);
  const d = createDraft(cosmetic, p, 'sunlike', { radius: TUNING.radius, dir: 1 });
  d.tier = node.tier;
  addBody(d, makeStar(cosmetic, { name: d.name, ...TUNING.star, mass: 1 }));

  const { layoutSeed, bands } = TUNING;
  const fixed = makeRng(derive(layoutSeed, 'parts'));
  const chains = layChains(d, makeRng(layoutSeed), {
    make: (slot) => makePart(d, fixed, slot),
    least: Math.min(...bands.map(([lo]) => lo)),
    bands,
    firstOff: TUNING.firstOff,
    beside: TUNING.beside,
  });
  // Only for a balance this layout was never flown with.
  if (!chains) return fallbackSunlike(p);
  const [second, third] = chains.inner as [BodySpec, BodySpec];
  const middle = chains.gates[1]!;
  second.anchor!.ringRadius = TUNING.wideRing;
  sprinklePickups(makeRng(derive(layoutSeed, 'pickups')), d, lootBudget(p), {
    hosts: [middle, second, third].map((body, i) => ({ body, worth: TUNING.arcs[i]! })),
    paths: chains.paths,
  });
  return finish(d);
}
