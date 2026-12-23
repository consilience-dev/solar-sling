/** The bodies that fill a chain: planets, dwarf planets, big asteroids, comets and wrecks. */
import type { Rng } from '@/contracts/core-api';
import type { BodySpec } from '@/contracts/system';
import { lerp } from '@/core';
import { type ChainOptions, type ChainSlot, type Chains, layChains } from './chains';
import {
  classForOrbit,
  type Draft,
  type LooseBody,
  makeAsteroid,
  makePlanet,
  makeStation,
  planetName,
} from './kit';
import { type Loot, sprinklePickups } from './pickups';
import { type PlanetClass, type Range, TABLES } from './tables';

export type CastKind = 'planet' | 'giant' | 'asteroid' | 'comet' | 'wreck';
/** How often each kind turns up, relative to the others. */
export type Cast = Partial<Record<CastKind, number>>;

const TUNING = {
  radius: {
    planet: [2.2, 3.2],
    giant: [4.2, 5.4],
    asteroid: [1.6, 2.4],
    comet: [1.6, 2],
  } satisfies Record<string, Range>,
  /** Chain stages are drawn far larger than the star: climate zones follow the stage instead. */
  climateScale: 0.05,
  /** Bodies with harvest arcs: the deepest ones of the inner chain, and some of the outer. */
  hosts: { inner: 3, outer: 2, outerWorth: 0.6, starWorth: 1.3 },
};

function pickKind(rng: Rng, cast: Cast): CastKind {
  const entries = Object.entries(cast) as Array<[CastKind, number]>;
  let left = rng.float() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [kind, w] of entries) {
    left -= w;
    if (left < 0) return kind;
  }
  return entries[0]![0];
}

/** A body for a slot, drawn from the cast. Giants keep to the outer half, wrecks never open a lane. */
export function castBody(
  d: Draft,
  rng: Rng,
  slot: ChainSlot,
  cast: Cast,
  classes?: readonly PlanetClass[],
): LooseBody {
  const { radius, climateScale } = TUNING;
  const name = planetName(d.name, slot.index);
  let kind = pickKind(rng, cast);
  if (kind === 'giant' && slot.role === 'inner') kind = 'planet';
  if (kind === 'wreck' && slot.role === 'gate') kind = 'asteroid';
  switch (kind) {
    case 'planet': {
      const cls = classes ? rng.pick(classes) : classForOrbit(rng, slot.a, climateScale * d.radius);
      return makePlanet(rng, { name, class: cls, radius: rng.range(...radius.planet) });
    }
    case 'giant': {
      const cls = rng.pick(['gasGiant', 'gasGiant', 'iceGiant'] as const);
      return makePlanet(rng, { name, class: cls, radius: rng.range(...radius.giant) });
    }
    case 'comet':
      return makePlanet(rng, { name, class: 'ice', radius: rng.range(...radius.comet) });
    case 'asteroid':
      return makeAsteroid(rng, name, rng.range(...radius.asteroid));
    case 'wreck':
      return makeStation(rng, name, 'beacon');
  }
}

export interface CastOptions extends Omit<ChainOptions, 'make'> {
  cast: Cast;
  /** Planet classes to choose from. By distance from the star when omitted. */
  classes?: readonly PlanetClass[];
}

/** `layChains` with bodies from a cast. */
export const castChains = (d: Draft, rng: Rng, o: CastOptions): Chains | null =>
  layChains(d, rng, { ...o, make: (slot) => castBody(d, rng, slot, o.cast, o.classes) });

/** Harvest arcs along the chains: the richest ones on the deepest bodies of the inner chain. */
export function chainPickups(
  rng: Rng,
  d: Draft,
  chains: Chains,
  budget: Loot,
  extra: ReadonlyArray<{ body: BodySpec; worth: number }> = [],
): void {
  const { hosts: h } = TUNING;
  // The star joins in more often as the tier rises, with its best arc at the edge of the heat.
  const star = d.bodies.find((b) => b.heat && b.anchor && !b.orbit && b.parent < 0);
  const brave = star && rng.chance(lerp(...TABLES.pickups.diveChance, d.tier));
  const deep = [...chains.inner].sort((a, b) => a.orbit!.a - b.orbit!.a).slice(0, h.inner);
  const wide = rng.shuffle([...chains.gates, ...chains.outer]).slice(0, h.outer);
  sprinklePickups(rng, d, budget, {
    hosts: [
      ...extra,
      ...(brave ? [{ body: star, worth: h.starWorth }] : []),
      ...deep.map((body) => ({ body, worth: 1 })),
      ...wide.map((body) => ({ body, worth: h.outerWorth })),
    ],
    paths: chains.paths,
  });
}
