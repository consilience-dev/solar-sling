import { clamp, PI, sin } from '@/core/dmath';
import type { Dir, Point, Ship, ShipEvent, ShipInput, Tell } from './types';

/**
 * The sling: the ship throws its field out to a point where it grips the gas, and swings round it on a line. The line
 * only ever pulls toward that anchor, so it turns the ship and never speeds it up.
 */

type SlingEnd = Extract<ShipEvent, { type: 'slingEnd' }>['cause'];

/** Throws the anchor on a fresh press, and draws it in when the button is let go. */
export function holdSling(s: Ship, { sling = false }: ShipInput, tell: Tell<ShipEvent>): void {
  const isPressed = sling && !s.slingWasDown;
  s.slingWasDown = sling;
  if (s.isSlung && !sling) endSling(s, 'release', tell);
  if (isPressed && !s.isSlung && s.tuning.slingPull > 0) throwAnchor(s, tell);
}

/** Draws the anchor in, for whatever reason, and leaves the velocity as it is. */
export function endSling(s: Ship, cause: SlingEnd, tell: Tell<ShipEvent>): void {
  if (!s.isSlung) return;
  s.isSlung = false;
  s.slingWait = s.tuning.slingWait;
  s.slingForce = 0;
  tell({ type: 'slingEnd', cause });
}

/**
 * What the line does to the velocity in this step, last of all, so that it holds against every other push. It is no
 * spring: it pulls just so hard that the ship comes no farther out than the line is long. At its limit it pays out.
 */
export function swing(s: Ship, tell: Tell<ShipEvent>, dt: number): void {
  s.slingWait = Math.max(0, s.slingWait - dt);
  s.slingForce = 0;
  if (!s.isSlung) return;
  const { slingPull, slingBurn, slingDry, slingReach, slingParts } = s.tuning;
  const { anchor, anchorGas } = s;
  const r: Dir = [s.x - anchor[0], s.y - anchor[1], s.z - anchor[2]];
  const u: Dir = [s.vx - anchorGas[0], s.vy - anchorGas[1], s.vz - anchorGas[2]];
  for (let i = 0; i < 3; i++) anchor[i] = anchor[i]! + anchorGas[i]! * dt;
  const far = length(r);
  const out: Dir = [r[0] / far, r[1] / far, r[2] / far];
  const outward = dot(u, out);
  const speed = length(u);
  const round = Math.max(0, speed * speed - outward * outward) * dt * dt;
  // Along the line, how fast it may move for its step to end no farther out than the line is long.
  const most = (Math.sqrt(Math.max(0, s.slingLength * s.slingLength - round)) - far) / dt;
  const needed = Math.max(0, outward - most) / dt;
  const force = Math.min(needed, slingPull);
  const isPaid = pay(s, (force / slingBurn) * dt, tell);
  if (!isPaid && needed > slingDry) {
    endSling(s, 'dry', tell);
    return;
  }
  s.slingForce = force;
  s.slingSeconds += dt;
  const v: Dir = [u[0], u[1], u[2]];
  for (let i = 0; i < 3; i++) v[i] = v[i]! - out[i]! * force * dt;
  // A step is a straight piece of the circle, which would make the very first one a hair faster.
  const after = length(v);
  const kept = after > speed ? speed / after : 1;
  s.vx = anchorGas[0] + v[0] * kept;
  s.vy = anchorGas[1] + v[1] * kept;
  s.vz = anchorGas[2] + v[2] * kept;
  if (needed <= slingPull) return;
  const next = length([r[0] + v[0] * dt, r[1] + v[1] * dt, r[2] + v[2] * dt]);
  s.slingLength = Math.max(s.slingLength, next);
  if (s.slingLength >= slingParts * slingReach) endSling(s, 'parted', tell);
}

/** Burns the fuel for the pull, and says whether there was enough. A line that asks for little holds on an empty tank. */
function pay(s: Ship, wanted: number, tell: Tell<ShipEvent>): boolean {
  if (wanted <= 0) return true;
  const burned = Math.min(s.fuel, wanted);
  s.fuel -= burned;
  s.fuelBurned += burned;
  s.slingFuel += burned;
  if (s.fuel === 0 && burned > 0 && !s.isDry) {
    s.isDry = true;
    tell({ type: 'empty' });
  }
  return burned === wanted;
}

function throwAnchor(s: Ship, tell: Tell<ShipEvent>): void {
  const { slingLeast, slingReach, slingDry } = s.tuning;
  const u: Dir = [s.vx - s.gas[0], s.vy - s.gas[1], s.vz - s.gas[2]];
  const speed = length(u);
  const why =
    s.slingWait > 0
      ? 'wait'
      : speed < slingLeast
        ? 'slow'
        : s.fuel <= 0 && (speed * speed) / slingReach > slingDry
          ? 'dry'
          : null;
  if (why) {
    tell({ type: 'slingNo', why });
    return;
  }
  const way: Dir = [u[0] / speed, u[1] / speed, u[2] / speed];
  const side = sideOf(s, way);
  const at: Point = { x: s.x, y: s.y, z: s.z };
  s.anchor[0] = at.x + side[0] * slingReach;
  s.anchor[1] = at.y + side[1] * slingReach;
  s.anchor[2] = at.z + side[2] * slingReach;
  for (let i = 0; i < 3; i++) s.anchorGas[i] = s.gas[i]!;
  s.slingLength = slingReach;
  s.isSlung = true;
  s.slings += 1;
  tell({ type: 'sling', x: s.anchor[0], y: s.anchor[1], z: s.anchor[2] });
}

/** At right angles to the way: where the nose leans, else toward the goal, else over the roof. */
function sideOf(s: Ship, way: Dir): Dir {
  const least = sin((clamp(s.tuning.slingLean, 0, 90) * PI) / 180);
  const { goal } = s;
  const toGoal = goal ? unit([goal.x - s.x, goal.y - s.y, goal.z - s.z]) : null;
  for (const lean of [s.nose, toGoal, s.up, s.right]) {
    if (!lean) continue;
    const along = dot(lean, way);
    const across: Dir = [
      lean[0] - way[0] * along,
      lean[1] - way[1] * along,
      lean[2] - way[2] * along,
    ];
    if (length(across) > (lean === toGoal ? 1e-6 : least)) return unit(across);
  }
  return [...s.up];
}

const dot = (a: Readonly<Dir>, b: Readonly<Dir>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Readonly<Dir>): number => Math.sqrt(dot(a, a));

function unit(a: Readonly<Dir>): Dir {
  const far = length(a) || 1;
  return [a[0] / far, a[1] / far, a[2] / far];
}
