import { acos, cos, log, PI, pow, TAU } from '@/core/dmath';
import type { Body } from './types';

/** The physics that a body's numbers answer to, in km, s and Suns. Nothing in here knows of a flight. */

/** G times the mass of the Sun, km³/s². */
export const SUN_GM = 1.32712e11;
export const LIGHT = 299_792.458;
export const SUN_RADIUS = 695_700;
export const SUN_KELVIN = 5772;
/** The heaviest a white dwarf can be. */
const DWARF_LIMIT = 1.433;

const share = (a: number) => Math.min(1, Math.max(0, a));

/** Radius of the horizon of a hole. Spin makes it smaller, at most by half. */
export function horizonOf(mass: number, spin = 0): number {
  const a = share(spin);
  return ((SUN_GM * mass) / (LIGHT * LIGHT)) * (1 + Math.sqrt(1 - a * a));
}

/** How close gas can go round a hole and not fall in, km, with its spin (`way` 1) or against it (-1). */
export function closestOrbit(mass: number, spin = 0, way: 1 | -1 = 1): number {
  const a = share(spin);
  const third = 1 / 3;
  const z1 = 1 + pow(1 - a * a, third) * (pow(1 + a, third) + pow(1 - a, third));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  const r = 3 + z2 - way * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
  return (r * SUN_GM * mass) / (LIGHT * LIGHT);
}

/** How close light can go round a hole, km. */
export function lightOrbit(mass: number, spin = 0, way: 1 | -1 = 1): number {
  const r = 2 * (1 + cos((2 / 3) * acos(-way * share(spin))));
  return (r * SUN_GM * mass) / (LIGHT * LIGHT);
}

/** The heavier a white dwarf, the smaller it is (Nauenberg 1972), km. */
export function dwarfRadius(mass: number): number {
  const m = pow(mass / DWARF_LIMIT, 2 / 3);
  return 0.0112 * SUN_RADIUS * Math.sqrt(1 / m - m);
}

/** All the light of a body, in Suns: by its size and heat, and nothing else. */
export function lightOf({ radius, kelvin = 0 }: Pick<Body, 'radius' | 'kelvin'>): number {
  const r = radius / SUN_RADIUS;
  const t = kelvin / SUN_KELVIN;
  return r * r * t * t * t * t;
}

/** The pull at the surface, km/s². */
export const surfacePull = ({ mass, radius }: Pick<Body, 'mass' | 'radius'>): number =>
  (SUN_GM * mass) / (radius * radius);

/** Kepler's third law: seconds for once round, for the two masses together. */
export const orbitSeconds = (mass: number, apart: number): number =>
  TAU * Math.sqrt((apart * apart * apart) / (SUN_GM * mass));

/** The other way round: how far apart two things are that take so long, km. */
export const orbitApart = (mass: number, seconds: number): number =>
  pow((SUN_GM * mass * seconds * seconds) / (TAU * TAU), 1 / 3);

/**
 * How large a body may be before the other one of its pair draws its gas over, as a share of the distance (Eggleton
 * 1983). `ratio` is its own mass over the other's.
 */
export function lobeOf(ratio: number): number {
  const a = pow(ratio, 1 / 3);
  return (0.49 * a * a) / (0.6 * a * a + log(1 + a));
}

/** Where the pulls of a pair cancel between them, as a share of the way from the first to the second. */
export function balancePoint(first: number, second: number): number {
  const m = second / (first + second);
  let [lo, hi] = [0, 1];
  // Below it the first wins, above it the second. The push outward of the turning is part of the sum.
  for (let i = 0; i < 60; i++) {
    const x = (lo + hi) / 2;
    const toSecond = m / ((1 - x) * (1 - x)) - (1 - m) / (x * x) + x - m;
    if (toSecond > 0) hi = x;
    else lo = x;
  }
  return (lo + hi) / 2;
}

/** Seconds until two holes on a circle meet, for what they lose in gravity waves (Peters 1964). */
export function mergeSeconds(first: number, second: number, apart: number): number {
  const m = SUN_GM / (LIGHT * LIGHT);
  const far = apart * apart * apart * apart;
  return (5 * far) / (256 * LIGHT * m * m * m * first * second * (first + second));
}

/** Speed at which a thing in free fall passes a place, coming from rest far away, km/s. */
export const fallSpeed = (mass: number, far: number): number =>
  Math.sqrt((2 * SUN_GM * mass) / far);

export const degrees = (x: number): number => (x * PI) / 180;
