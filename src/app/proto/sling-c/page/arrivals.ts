/** Each system brings something new, and nothing is on the screen before its system. Home is number 0. */
const ARRIVES = { hull: 1, wall: 1, rocks: 1, fuel: 2, boost: 3 } as const;
export type Thing = keyof typeof ARRIVES;

export const hasArrived = (thing: Thing, system: number): boolean => system >= ARRIVES[thing];
/** The system that brings it. */
export const arrivesIn = (thing: Thing): number => ARRIVES[thing];
