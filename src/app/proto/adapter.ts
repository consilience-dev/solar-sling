import { momentum } from '@/sim';
import type { Hands } from './input';
import type { Gauges } from './view';

/**
 * The one place where the page meets the shape of the model, so that a change to the model's types is a
 * change here and nowhere else in the page.
 */

export type Flight = momentum.Flight;

export const blankInput = (): momentum.FlightInput => ({
  pitch: 0,
  yaw: 0,
  roll: 0,
  boost: false,
  dodge: false,
  dodgeX: 0,
  dodgeY: 0,
});

export function toModel(hands: Readonly<Hands>, out: momentum.FlightInput): momentum.FlightInput {
  out.pitch = hands.pitch;
  out.yaw = hands.yaw;
  out.roll = hands.roll;
  out.boost = hands.thrust;
  out.dodge = hands.dodge;
  out.dodgeX = hands.dirX;
  out.dodgeY = hands.dirY;
  return out;
}

export function gaugesOf(s: Readonly<Flight>, out: Gauges): Gauges {
  out.fuel = s.boost / 100;
  out.boosts = 0;
  return out;
}

/** Thrust is held and there is nothing to burn. */
export const isEmpty = (s: Readonly<Flight>, hands: Readonly<Hands>): boolean =>
  hands.thrust && s.boost <= 0;

export const spentOf = (s: Readonly<Flight>): { fuelBurned: number; boostsUsed: number } => ({
  fuelBurned: s.boostBurned,
  boostsUsed: 0,
});

/** The course for a seed. `density` scales the rocks, 1 being the tuned course. */
export function courseFor(seed: number, _density: number): momentum.FlightLeg {
  return momentum.makeLeg(seed);
}

export const HULL = 4;
