import type { Rng } from '@/contracts';
import { clamp, exp, pow } from '@/core/dmath';
import { derive, makeRng } from '@/core/prng';
import { around, type Body, lightOf, type Node, orbitSeconds, SUN_KELVIN } from '../bodies/index';
import { EARTH_MASS, EARTH_RADIUS, sizeOf, warmthAt } from './laws';
import type { PlanetBody, Sun } from './types';

/**
 * Whole star systems by their address. Which planets a star has is drawn by the shares that surveys found, so that the
 * galaxy as a whole is like the real one. Nothing is stored: the address is the system.
 */

const AU = 1.495978707e8;
const DAY = 86_400;

/** Shares and sizes that surveys give, and where they stop, our guesses. Masses in Earths. */
export const CENSUS = {
  /** Goes up with every change that moves ground, air or an orbit. Old addresses keep their old worlds by it. */
  version: 1,
  /** Kinds of stars, how common each is, and from which mass to which, in Suns. */
  stars: [
    [0.73, 0.09, 0.6],
    [0.14, 0.6, 0.85],
    [0.08, 0.85, 1.08],
    [0.04, 1.08, 1.5],
    [0.01, 1.5, 2.3],
  ] as const,
  /** Thousand million years. */
  ages: [0.4, 11] as const,
  /** The first planet's year, days, and each next one's as so many of it. */
  first: [1.6, 11] as const,
  steps: [1.45, 2.7] as const,
  /** Close to a small red star are this many rocks and small gas worlds, and round one like the Sun (2602.23364). */
  close: { red: 1.1, sun: 1 },
  /** Of planets inside the line of ice, how many are small gas worlds. */
  gassy: { red: 0.14, sun: 0.5 },
  /** Stars that have a giant beyond the line of ice (California Legacy Survey), and one that came close. */
  giants: { sun: 0.2, close: 0.007 },
  /** The line of ice, AU, for the light of the Sun. */
  iceLine: 2.7,
  most: 9,
  moons: 4,
};

export interface Orbiting {
  address: string;
  body: PlanetBody;
  /** From the middle of what it goes round, km, and where it is at the start, as a share of a round. */
  apart: number;
  start: number;
  moons: readonly Orbiting[];
}

export interface PlanetSystem {
  address: string;
  star: Body;
  /** Of all of them, thousand million years. */
  age: number;
  planets: readonly Orbiting[];
}

/** A star of that mass in the long middle of its life. */
export function starOf(mass: number, seed: number): Body {
  const light =
    mass < 0.43 ? 0.23 * pow(mass, 2.3) : mass < 2 ? pow(mass, 4) : 1.4 * pow(mass, 3.5);
  const size = pow(mass, 0.8);
  const kelvin = SUN_KELVIN * pow(light / (size * size), 0.25);
  return { id: 'star', kind: 'star', mass, radius: size * 695_700, kelvin, seed };
}

export const sunOver = (star: Body, km: number, age: number): Sun => ({
  ...{ mass: star.mass, light: lightOf(star), kelvin: star.kelvin ?? SUN_KELVIN },
  ...{ distance: km / AU, age },
});

/** `1-k3f` is a star, `1-k3f-2` its third planet, and `1-k3f-2-0` that one's first moon. */
export function systemAt(address: string): PlanetSystem {
  const [version, name] = address.split('-');
  if (Number(version) !== CENSUS.version || !name || !/^[0-9a-z]+$/.test(name))
    throw new Error(`No such address: ${address}`);
  const seed = Number.parseInt(name, 36);
  const rng = makeRng(derive(seed, 'star'));
  const [, from, to] = CENSUS.stars[rng.weighted(CENSUS.stars.map(([share]) => share))]!;
  const star = starOf(rng.range(from, to), seed);
  // A heavy star does not live long.
  const age = Math.min(rng.range(...CENSUS.ages), 8 * pow(star.mass, -2.5));
  return { address, star, age, planets: planetsOf(star, age, seed, address) };
}

/** The planets of any star, from the inside out. */
export function planetsOf(star: Body, age: number, seed: number, address = 'here'): Orbiting[] {
  const rng = makeRng(derive(seed, 'planets'));
  const red = clamp((0.75 - star.mass) / 0.35, 0, 1);
  const between = (a: number, b: number) => a + (b - a) * red;
  const { first, steps, giants, most } = CENSUS;
  const iceLine = CENSUS.iceLine * Math.sqrt(lightOf(star));
  const hasGiants = rng.chance(giants.sun * Math.min(2, star.mass));
  const found: Orbiting[] = [];
  const add = (days: number, draw: (sun: Sun, own: Rng) => PlanetBody) => {
    const n = found.length;
    const own = makeRng(derive(seed, 'planet', n));
    const apart = pow((1.32712e11 * star.mass * (days * DAY) * (days * DAY)) / 39.4784176, 1 / 3);
    const sun = sunOver(star, apart, age);
    const body = { ...draw(sun, own), id: `planet-${n}`, seed: derive(seed, 'ground', n) };
    const name = `${address}-${n}`;
    const orbiting = { address: name, body, apart, start: own.float() };
    found.push({ ...orbiting, moons: moonsOf(orbiting, star.mass, own) });
  };
  if (rng.chance(giants.close * star.mass)) add(rng.range(2, 6), giant);
  else {
    let days = rng.range(...first);
    const count = Math.min(most, 1 + Math.floor(rng.range(1, 4.5) + rng.range(0, 4)));
    let hadGiant = false;
    for (let i = 0; i < count; i++, days *= rng.range(...steps)) {
      const far = sunOver(star, 0, age);
      const au = pow(star.mass * (days / 365.25) * (days / 365.25), 1 / 3);
      const isFar = au > iceLine;
      // The way out to the giants is long, and little has been found on it.
      if (isFar && hasGiants && (!hadGiant || rng.chance(0.4))) {
        hadGiant = true;
        days *= rng.range(1, 2);
        add(days, giant);
      } else if (rng.chance(isFar ? 0.45 : between(CENSUS.gassy.sun, CENSUS.gassy.red)))
        add(days, smallGas);
      else add(days, isFar ? iceRock : rock);
      if (au > 12 * Math.max(1, far.light)) break;
    }
    if (hasGiants && !hadGiant) {
      const au = iceLine * rng.range(1, 3.5);
      add(Math.max(days, 365.25 * Math.sqrt((au * au * au) / star.mass)), giant);
    }
  }
  return found;
}

const make = (mass: number, water: number, gas: number, sun: Sun, more: Partial<PlanetBody>) =>
  ({
    ...{ id: '', kind: 'planet', mass: mass * EARTH_MASS, water, gas },
    radius: sizeOf(mass, water, gas, warmthAt(sun)) * EARTH_RADIUS,
    ...more,
  }) satisfies PlanetBody;

function rock(sun: Sun, rng: Rng): PlanetBody {
  const mass = clamp(1.3 * exp(rng.normal(0, 0.75)), 0.04, 9);
  // Most are dry like the Earth. Some came in from beyond the line of ice, and brought much of it along.
  const water = rng.chance(0.18) ? rng.range(0.02, 0.4) : 0.00023 * exp(rng.normal(-0.6, 1.6));
  return make(mass, Math.min(0.4, water), 0, sun, {});
}
function iceRock(sun: Sun, rng: Rng): PlanetBody {
  return make(clamp(0.6 * exp(rng.normal(0, 1.1)), 0.003, 6), rng.range(0.15, 0.5), 0, sun, {});
}
function smallGas(sun: Sun, rng: Rng): PlanetBody {
  const mass = clamp(8 * exp(rng.normal(0, 0.55)), 3, 40);
  return make(
    mass,
    rng.range(0, 0.4),
    clamp(0.02 * exp(rng.normal(0, 0.9)) * (mass / 8), 0.006, 0.3),
    sun,
    {},
  );
}
function giant(sun: Sun, rng: Rng): PlanetBody {
  const mass = clamp(220 * exp(rng.normal(0, 0.95)), 50, 4000);
  return make(mass, 0.03, rng.range(0.6, 0.95), sun, { look: 'giant' });
}

/** Moons of a giant, as Jupiter has them: about a ten-thousandth of its mass in all. */
function moonsOf(of: Omit<Orbiting, 'moons'>, star: number, rng: Rng): Orbiting[] {
  const { body, apart, address } = of;
  const gas = body.gas ?? 0;
  if (gas < 0.05) return [];
  // The star takes away what is farther out than this.
  const holds = 0.3 * apart * pow(body.mass / (3 * star), 1 / 3);
  const moons: Orbiting[] = [];
  const count = rng.int(1, CENSUS.moons);
  let far = body.radius * rng.range(5.2, 7);
  for (let n = 0; n < count && far < holds; n++, far *= rng.range(1.5, 1.9)) {
    const mass = clamp(((body.mass / EARTH_MASS) * 1e-4 * rng.range(0.3, 1.2)) / 2, 0.0008, 2);
    // Nearest to the giant it is warm from the kneading, and dry.
    const kneaded = clamp(1.15 * pow((6 * body.radius) / far, 2.2), 0, 1);
    const water = n === 0 && rng.chance(0.5) ? 0 : rng.range(0.06, 0.5);
    const radius = sizeOf(mass, water, 0, 100) * EARTH_RADIUS;
    moons.push({
      ...{ address: `${address}-${n}`, apart: far, start: rng.float(), moons: [] },
      body: {
        ...{
          id: `${body.id || 'planet'}-moon-${n}`,
          kind: 'moon',
          mass: mass * EARTH_MASS,
          radius,
        },
        ...{ water, gas: 0, kneaded, seed: derive(body.seed ?? 1, 'moon', n) },
      },
    });
  }
  return moons;
}

/** The whole system as the nested pairs that `sim/bodies` lays out, for a map or a flight of its own scale. */
export function asNode(system: Pick<PlanetSystem, 'star' | 'planets'>): Node {
  return around(
    system.star,
    ...system.planets.map(({ body, moons, apart, start }): [Node, number, { start: number }] => [
      around(body, ...moons.map((m): [Node, number, { start: number }] => [m.body, m.apart, m])),
      apart,
      { start },
    ]),
  );
}

/** Days for once round. */
export const yearOf = (star: Body, apart: number): number => orbitSeconds(star.mass, apart) / DAY;
