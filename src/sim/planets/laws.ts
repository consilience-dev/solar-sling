import { exp, log, pow, smoothstep } from '@/core/dmath';
import type { Air, Deck, DeepGas, PlanetBody, Sun } from './types';

/** The physics that decides what a planet is. Masses in Earths where it says so, else as named. */

export const EARTH_MASS = 1 / 332_946;
export const EARTH_RADIUS = 6371;
const JUPITER = 317.8;
/** Of a gas, J/(mol K). */
const GAS = 8.314;

export const LAWS = {
  /** K at the Earth's distance from the Sun, for a body that swallows all of its light. */
  warmth: 278.5,
  /** The share of light that a body throws back, for the first guess of its warmth. */
  albedo: 0.3,
  giantAlbedo: 0.34,
  /** Deep gas warms on its way down by this power of the pressure (hydrogen that rises and falls). */
  warms: 0.3,
  /** kg for each mol of the gas of a giant. */
  giantMol: 0.0023,
  /** From the warmth that a giant glows with to that at 1 bar. */
  atOneBar: 1.34,
  /** Heat from the inside of a planet of Jupiter's mass at the age of 4.6, as the K that it would glow with alone. */
  inside: 100,
  /** kg/m³ of a ship with its field round it. Invented, like the ship: in thicker gas it floats. */
  shipDensity: 5,
  /**
   * The ship's field goes no deeper than this, whichever comes first: bar, K, and a share of the radius. Invented, like the
   * field. Farther down, the straight rise of the warmth and the even pull would not be true any more.
   */
  bears: { bar: 200, kelvin: 1100, share: 0.05 },
  /** Clouds of these form where the gas has cooled to so many K on its way up. */
  clouds: [
    ['ammonia', 149],
    ['sulfide', 210],
    ['water', 284],
    ['salt', 900],
    ['silicate', 1750],
  ] as const,
  /** How well a body has to hold its air to keep a thin one, and a thick one. */
  thin: 0.05,
  thick: 0.15,
};

/** Radius in Earths of a planet of that mass in Earths. Rock, then deep gas, then giants that gain weight and not size. */
export function sizeOf(mass: number, water: number, gas: number, warmth: number): number {
  if (gas < 0.005) {
    // Small ones are not pressed together by their own weight.
    const rock = mass < 0.1 ? 0.537 * pow(mass / 0.1, 0.32) : pow(mass, 0.27);
    return rock * (1 + 0.5 * water);
  }
  // The measured bends (Müller and others 2024), a little less for cold ones, which that list has few of.
  const small = 0.56 * pow(mass, 0.67) * (1 - 0.2 * smoothstep(15, 95, mass));
  const giant = 11.2 * pow(mass / JUPITER, -0.04);
  const swollen = 1 + 0.35 * smoothstep(1000, 2000, warmth);
  return Math.max(pow(mass, 0.27) * 1.25, Math.min(small, giant)) * swollen;
}

/** m/s² at the surface, from the mass in Suns and the radius in km. */
export const pullOf = ({ mass, radius }: Pick<PlanetBody, 'mass' | 'radius'>): number =>
  (1.32712e14 * mass) / (radius * radius);

/** Speed to get away for good, with the Earth's at 1. */
const leaving = ({ mass, radius }: Pick<PlanetBody, 'mass' | 'radius'>): number =>
  Math.sqrt(mass / EARTH_MASS / (radius / EARTH_RADIUS));

/** Light that falls on a planet, with the Earth's at 1. */
export const lightAt = (sun: Sun): number => sun.light / (sun.distance * sun.distance);

/** K of a body that only its star warms. */
export const warmthAt = (sun: Sun, albedo = LAWS.albedo): number =>
  LAWS.warmth * pow(lightAt(sun) * (1 - albedo), 0.25);

/**
 * How well a planet holds its air, with the Earth at 1. In the Solar System a line of light against the fourth power of the
 * speed to get away parts the worlds with air from those without. Small stars are harder on air: more of their light
 * is X-rays, and for longer.
 */
export function holdsAir(body: Pick<PlanetBody, 'mass' | 'radius'>, sun: Sun): number {
  const v = leaving(body);
  const harsh = pow(Math.min(1, sun.light), -0.35);
  return (v * v * v * v) / (lightAt(sun) * harsh);
}

/** A planet so close is turned by the tides until one side always faces the star. */
export const isLockedAt = (sun: Sun): boolean => sun.distance < 0.45 * pow(sun.mass, 1 / 3);

const MOL = { nitrogen: 0.029, carbonDioxide: 0.044, hydrogen: 0.0023, steam: 0.018 } as const;

export function airOf(of: Air['of'], bar: number, kelvin: number, pull: number): Air {
  const mol = MOL[of];
  return {
    ...{ of, bar },
    density: (bar * 1e5 * mol) / (GAS * kelvin),
    height: (GAS * kelvin) / (mol * pull),
  };
}

/** Warmer at the ground, K, for that much air. The Earth's gives 33, that of Venus about 430. */
export function blanket(of: Air['of'], bar: number, warmth: number): number {
  if (of === 'carbonDioxide') return 0.32 * warmth * log(1 + bar);
  return (of === 'nitrogen' ? 33 : 60) * pow(bar, 0.5);
}

/** The gas under the cloud tops of a planet without a ground, from what warms it. */
export function deepGas(body: PlanetBody, sun: Sun): DeepGas {
  const own = body.mass / EARTH_MASS / JUPITER;
  const inside = LAWS.inside * pow(own, 0.22) * pow(4.6 / Math.max(0.05, sun.age), 0.3);
  const outside = warmthAt(sun, LAWS.giantAlbedo);
  const glows = pow(pow(inside, 4) + pow(outside, 4), 0.25);
  const kelvin = glows * LAWS.atOneBar;
  const rise = (1000 * pullOf(body) * LAWS.giantMol * LAWS.warms) / GAS;
  const depthAt = (k: number) => (k - kelvin) / rise;
  const barAt = (k: number) => pow(k / kelvin, 1 / LAWS.warms);
  const decks: Deck[] = LAWS.clouds
    // Over a tenth of a bar the gas gets no colder on its way up, and too deep nobody sees a cloud.
    .filter(([, k]) => barAt(k) > 0.1 && barAt(k) < 60)
    .map(([of, k]) => ({ of, kelvin: k, bar: barAt(k), depth: depthAt(k) }));
  // Gas as dense as the ship: p / T grows by the power 1/warms - 1 of the warmth.
  const thin = (1e5 * LAWS.giantMol) / (GAS * kelvin);
  const light = kelvin * exp(log(LAWS.shipDensity / thin) / (1 / LAWS.warms - 1));
  const { bears } = LAWS;
  const most = Math.min(
    bears.kelvin,
    kelvin * pow(bears.bar, LAWS.warms),
    kelvin + rise * bears.share * body.radius,
  );
  // Gas that is too hot at 1 bar already carries the ship there.
  const k = Math.min(light, Math.max(kelvin, most));
  const floats = { depth: depthAt(k), bar: barAt(k), kelvin: k, isHeld: k < light };
  return { kelvin, rise, decks, floats };
}
