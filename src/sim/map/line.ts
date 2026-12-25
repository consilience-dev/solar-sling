import {
  type Dir,
  type ShipEvent,
  type ShipInput,
  slingSide,
  type Tell,
  throwLength,
} from '../flight/index';
import { rockAt } from './step';
import type { Visitor } from './types';

/**
 * A long line is not thrown through a star: with `slingLong` a fresh press does nothing while one is in its straight way.
 * Returns the hands as they are. Where the line is as short as ever nothing is asked, as in the race.
 */
export function clearLine(s: Visitor, input: ShipInput, tell: Tell<ShipEvent>): ShipInput {
  const isPressed = input.sling && !s.slingWasDown && !s.sling && s.slingWait <= 0;
  if (!s.tuning.slingLong || !isPressed) return input;
  const u: Dir = [s.vx - s.gas[0], s.vy - s.gas[1], s.vz - s.gas[2]];
  const speed = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
  if (speed < s.tuning.slingLeast) return input;
  const long = throwLength(speed, s.tuning);
  const side = slingSide(s, input);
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
