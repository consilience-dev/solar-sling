import type { Flight } from './adapter';

/** A list of what is taken that belongs to the copy, so that the picture can tell what a tick changed. */
function ownList<T extends { length: number; set(from: T): void; slice(): T }>(
  mine: T,
  theirs: T,
): T {
  if (mine === theirs || mine.length !== theirs.length) return theirs.slice();
  mine.set(theirs);
  return mine;
}

/** A copy of the state that the model will not touch, for drawing between two ticks. */
export function copyState(into: Flight, from: Readonly<Flight>): void {
  const { nose, up, right, push, keel, gas } = into;
  const taken = [into.wispTaken, into.orbTaken, into.gateTaken, into.rockHit, into.glided] as const;
  Object.assign(into, from);
  into.wispTaken = ownList(taken[0], from.wispTaken);
  into.orbTaken = ownList(taken[1], from.orbTaken);
  into.gateTaken = ownList(taken[2], from.gateTaken);
  into.glided = ownList(taken[4], from.glided);
  into.rockHit = ownList(taken[3], from.rockHit);
  for (let i = 0; i < 3; i++) {
    nose[i] = from.nose[i]!;
    up[i] = from.up[i]!;
    right[i] = from.right[i]!;
    push[i] = from.push[i]!;
    keel[i] = from.keel[i]!;
    gas[i] = from.gas[i]!;
  }
  into.nose = nose;
  into.up = up;
  into.right = right;
  into.push = push;
  into.keel = keel;
  into.gas = gas;
  into.sling = from.sling && { ...from.sling };
  into.hold = from.hold && { ...from.hold };
}
