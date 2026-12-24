import { hypot } from '@/core/dmath';
import { endSling } from './sling';
import { holdCeiling, square } from './step';
import type { Dir, Point, Ship, ShipEvent, Tell } from './types';

/** What a ship has in store: fuel, kicks, and the charge of its dodge. */
export type Store = Pick<Ship, 'fuel' | 'boostCharges' | 'dodgeReady'>;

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
  if (s.sling) s.sling.gas = [x, y, z];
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

/**
 * Sets it down somewhere else, flying along the unit vector `way` with its nose ahead and its roof up, as if it had
 * never done anything before: whatever it was in the middle of is over.
 */
export function placeShip(
  s: Ship,
  { x, y, z }: Readonly<Point>,
  way: Readonly<Dir>,
  speed: number,
  tell: Tell<ShipEvent>,
): void {
  endSling(s, 'release', tell);
  const side: Dir = [way[2], 0, -way[0]];
  const flat = hypot(side[0], side[2]);
  // Straight up or down any side will do.
  s.right = flat > 0 ? [side[0] / flat, 0, side[2] / flat] : [1, 0, 0];
  const r = s.right;
  s.nose = [way[0], way[1], way[2]];
  s.up = [
    way[1] * r[2] - way[2] * r[1],
    way[2] * r[0] - way[0] * r[2],
    way[0] * r[1] - way[1] * r[0],
  ];
  [s.x, s.y, s.z] = [x, y, z];
  [s.vx, s.vy, s.vz] = [way[0] * speed, way[1] * speed, way[2] * speed];
  s.pitchRate = 0;
  s.yawRate = 0;
  s.rollRate = 0;
  s.stall = 0;
  s.dodgeSafe = 0;
  s.keelWait = 0;
  s.leadWait = 0;
  s.slingWait = 0;
  s.landing = 'none';
  s.landed = -1;
  s.gliding = -1;
  s.glideTime = 0;
  s.fieldPress = 0;
  s.travel.fill(0);
}

/**
 * Turns it by a share of the way toward flying nose first along the unit vector `way`, with its roof toward `up`, or
 * however it is rolled. Its own turning stops.
 */
export function faceShip(
  s: Ship,
  way: Readonly<Dir>,
  up: Readonly<Dir> | null,
  share: number,
): void {
  // Tail first there is no nearest way round, so it goes over its wing.
  const isAstern = s.nose[0] * way[0] + s.nose[1] * way[1] + s.nose[2] * way[2] < -0.98;
  for (let i = 0; i < 3; i++) {
    const to = isAstern ? s.right[i]! : way[i]!;
    s.nose[i] = s.nose[i]! + (to - s.nose[i]!) * share;
    if (up) s.up[i] = s.up[i]! + (up[i]! - s.up[i]!) * share + s.right[i]! * 1e-3 * share;
  }
  square(s);
  s.pitchRate = 0;
  s.yawRate = 0;
}

/** Folds its keel for so long, s. The field is the anchor of something else. */
export function foldKeel(s: Ship, seconds: number): void {
  s.keelWait = Math.max(s.keelWait, seconds);
}

/** Sets what it has in store. */
export function stockShip(s: Ship, { fuel, boostCharges, dodgeReady }: Readonly<Store>): void {
  s.fuel = fuel;
  s.isDry = fuel <= 0;
  s.boostCharges = boostCharges;
  s.dodgeReady = dodgeReady;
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
