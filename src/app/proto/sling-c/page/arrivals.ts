/**
 * Each system brings something new, and nothing is on the screen before its system. Home is number 0.
 * With the engine the ship can steer from home on, and boost waits for one system more.
 */
const WITHOUT = { hull: 1, wall: 1, rocks: 1, engine: null, drops: null, boost: 2 } as const;
const WITH = { hull: 1, wall: 1, rocks: 1, engine: 0, drops: 2, boost: 3 } as const;
export type Thing = keyof typeof WITH;

/** The system that brings it, or null when this way of playing does without. */
export const arrivesIn = (thing: Thing, hasEngine: boolean): number | null =>
  (hasEngine ? WITH : WITHOUT)[thing];

export function hasArrived(thing: Thing, system: number, hasEngine: boolean): boolean {
  const from = arrivesIn(thing, hasEngine);
  return from !== null && system >= from;
}
