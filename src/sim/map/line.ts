import {
  type Dir,
  type GasAt,
  type ShipEvent,
  type ShipInput,
  type Tell,
  throwOf,
} from '../flight/index';
import { layerAt } from './bowl';
import { rockAt } from './step';
import type { Visitor } from './types';
import { streamAt } from './world';

/** How the gas of a map moves at a place. */
export const gasOf =
  ({ leg: { mist, whirlpool } }: Visitor): GasAt =>
  (at) =>
    whirlpool ? (layerAt(whirlpool, at)?.flow ?? [0, 0, 0]) : streamAt(mist ?? [], at);

/**
 * A long line is not thrown through a star: with `slingLong` a fresh press does nothing while one is in its straight way.
 * Returns the hands as they are. Where the line is as short as ever nothing is asked, as in the race.
 */
export function clearLine(s: Visitor, input: ShipInput, tell: Tell<ShipEvent>): ShipInput {
  const isPressed = input.sling && !s.slingWasDown && !s.sling && s.slingWait <= 0;
  if (!s.tuning.slingLong || !isPressed) return input;
  const { speed, long, side } = throwOf(s, input, gasOf(s));
  if (speed < s.tuning.slingLeast) return input;
  const at: Dir = [0, 0, 0];
  for (const rock of s.leg.rocks) {
    // Only a star never gives way.
    if (rock.shove === undefined) continue;
    rockAt(rock, s.t, at);
    const to: Dir = [at[0] - s.x, at[1] - s.y, at[2] - s.z];
    const along = to[0] * side[0] + to[1] * side[1] + to[2] * side[2];
    const near = Math.min(long, Math.max(0, along));
    const off: Dir = [to[0] - side[0] * near, to[1] - side[1] * near, to[2] - side[2] * near];
    if (off[0] * off[0] + off[1] * off[1] + off[2] * off[2] >= rock.radius * rock.radius) continue;
    // One press is one try.
    s.slingWasDown = true;
    tell({ type: 'slingNo', why: 'star' });
    return input;
  }
  return input;
}
