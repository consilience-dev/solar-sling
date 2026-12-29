import { type Matrix4, Quaternion, Vector3 } from 'three';
import type { Key, Take } from './script';

/**
 * The fight between the first great hit and the second: when it goes on, its cameras, and how the ship turns away. A
 * sketch that waits for PG's word, and easy to take out: `VITE_PROPOSED=fight` alone brings it.
 */
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const FIGHT = { from: 55, until: 74.5 } as const;
/** Small ships leave in the fourth picture: the first of them so many seconds after it starts. */
export const LEAVE = { from: 65.3, until: 69, first: 0.5 } as const;
/** She turns her nose down, to where the planet is, and away from the claw. Heavy: it takes seconds to be seen. */
const TURN = {
  ...{ from: 68.4, about: v(0, 0, -1), by: v(-0.42, 0.1, 0.3) },
  /** Seconds in which her thrusters bring her to her full turning, and how much of `by` she turns each second then. */
  ...{ ease: 3.2, fast: 0.24 },
};
/** How much of her turn is done: she never stops turning in the picture. */
export function turned(t: number): number {
  const s = t - TURN.from;
  if (s <= 0 || t > FIGHT.until) return 0;
  return (TURN.fast * s * s) / (s + TURN.ease);
}
const q = new Quaternion();
const axis = TURN.by.clone().normalize();
/** Lays her turn over the place of anything that is told in the ship's own frame. */
export function turnAway(t: number, pose: Matrix4, spare: Matrix4): Matrix4 {
  const k = turned(t);
  if (k === 0) return pose;
  const { x, y, z } = TURN.about;
  pose.premultiply(spare.makeTranslation(-x, -y, -z));
  pose.premultiply(
    spare.makeRotationFromQuaternion(q.setFromAxisAngle(axis, TURN.by.length() * k)),
  );
  return pose.premultiply(spare.makeTranslation(x, y, z));
}

const take = (shot: string, from: number, long: number, shake: number, ...keys: Key[]): Take => ({
  ...{ shot, from, long, shake, keys },
});
const LEAVES = LEAVE.until - LEAVE.from;
export const FIGHTING: readonly Take[] = [
  // Over two of her guns, up to the claw that they fire at.
  take(
    ...(['f1', FIGHT.from, 4, 0.12] as const),
    [0, v(-1.7, 2.75, -11.2), v(2.6, 3.35, -2.5), 50],
    [4, v(-1.6, 2.8, -11), v(2.7, 3.4, -2.5), 50],
  ),
  // Far behind her, with a long lens: her fire dies on its shield.
  take(
    ...(['f2', 59.2, 2.2, 0.1] as const),
    [0, v(-74, 1, -92), v(0, 9, -9), 24],
    [2.2, v(-74, 1.4, -91), v(0, 9, -9), 24],
  ),
  // Along her side: hit after hit on her shield, and each one leaves it weaker.
  take(
    ...(['f3', 61.5, 3.5, 0.2] as const),
    [0, v(17.5, 4.6, -12), v(3.6, 1.8, 5), 44],
    [3.5, v(17.5, 4.7, -11.2), v(3.6, 1.8, 5.4), 44],
  ),
  // Below the hangar, on the side that the ship herself covers.
  take(
    ...(['f4', LEAVE.from, LEAVES, 0.12] as const),
    [0, v(-15.5, -3.1, -6), v(-5.2, 1.3, 3), 54],
    [LEAVES, v(-15.9, -3, -6.7), v(-5.8, 1.5, 2.2), 54],
  ),
  // The whole of it: the planet below, the claw above, and she turns down between them.
  take(
    ...(['f5', 69.3, 5, 0.06] as const),
    [0, v(-29, -0.5, -33), v(1, 5.2, 0), 58],
    [5, v(-30, 0, -34.5), v(1, 4.4, 0), 58],
  ),
];
