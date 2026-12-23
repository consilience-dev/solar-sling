import { holdCeiling } from './step';
import type { Dir, Point, Ship } from './types';

/** All that the world and the rules of a game may do to a ship. */

/**
 * Changes the velocity of the ship. A ship that hangs in a stall sinks to a velocity of its own, so the change is
 * done to that one too, or the stall would swallow it.
 */
export function pushShip(s: Ship, change: (v: Dir) => void): void {
  const v: Dir = [s.vx, s.vy, s.vz];
  change(v);
  if (s.stall > 0) change(s.hangV);
  [s.vx, s.vy, s.vz] = v;
}

/** Says how the gas moves that the ship is in. */
export function setGas(s: Ship, [x, y, z]: Readonly<Dir>): void {
  s.gas[0] = x;
  s.gas[1] = y;
  s.gas[2] = z;
}

/** Says where the ship is bound for. */
export function setGoal(s: Ship, goal: Readonly<Point> | null): void {
  s.goal = goal;
}

/** Says how the gas moves that the anchor of the sling is in. */
export function setAnchorGas(s: Ship, [x, y, z]: Readonly<Dir>): void {
  s.anchorGas[0] = x;
  s.anchorGas[1] = y;
  s.anchorGas[2] = z;
}

/** A blow, all at once. */
export function shoveShip(s: Ship, [x, y, z]: Readonly<Dir>): void {
  s.vx += x;
  s.vy += y;
  s.vz += z;
  holdCeiling(s);
}

/** Puts it back on a surface that it ran into, and sends it off along the unit vector `way`, this fast at least. */
export function throwShip(s: Ship, { x, y, z }: Point, way: Readonly<Dir>, speed: number): void {
  s.x = x;
  s.y = y;
  s.z = z;
  const more = Math.max(0, speed - (s.vx * way[0] + s.vy * way[1] + s.vz * way[2]));
  s.stall = 0;
  shoveShip(s, [way[0] * more, way[1] * more, way[2] * more]);
}

export function addFuel(s: Ship, fuel: number): void {
  s.fuel = Math.min(s.tuning.maxFuel, s.fuel + fuel);
}

export function addCharges(s: Ship, charges: number): void {
  s.boostCharges = Math.min(s.tuning.maxCharges, s.boostCharges + charges);
}

/** Gives the charge of the dodge back, and says whether it was missing. */
export function giveDodge(s: Ship): boolean {
  if (s.dodgeReady >= 1) return false;
  s.dodgeReady = 1;
  return true;
}
