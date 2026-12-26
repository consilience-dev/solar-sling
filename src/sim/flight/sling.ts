import { clamp, hypot, PI, sin } from '@/core/dmath';
import type { Dir, Point, Ship, ShipEvent, ShipInput, Tell } from './types';

/**
 * The sling: the ship throws its field out to a point where it grips the gas, and swings round it on a line. The line
 * only ever pulls toward that anchor, so it turns the ship and never speeds it up.
 */

const TUNING = {
  /** A long line is thrown so far that a ship swings with this pull, cu/s², however much more the line stands. */
  longPull: 900,
  /**
   * Where the knot lands and how the gas moves there hang on each other. So the anchor flies out in steps of so many cu, and
   * grips at the first place where the line is long enough for the gas that is there. No throw is longer than `most`.
   */
  step: 10,
  most: 1200,
};

type SlingEnd = Extract<ShipEvent, { type: 'slingEnd' }>['cause'];

/** How the gas moves at a place, cu/s. */
export type GasAt = (at: Readonly<Point>) => Dir;

/** Throws the anchor on a fresh press, and draws it in when the button is let go. */
export function holdSling(s: Ship, input: ShipInput, tell: Tell<ShipEvent>, gasAt?: GasAt): void {
  const { sling = false } = input;
  const isPressed = sling && !s.slingWasDown;
  s.slingWasDown = sling;
  if (s.sling && !sling) endSling(s, 'release', tell);
  if (isPressed && !s.sling && s.tuning.slingPull > 0) throwAnchor(s, input, tell, gasAt);
}

/** How long a line is thrown at this speed through the gas, cu. */
export function throwLength(
  speed: number,
  { slingReach, slingPull, slingLong }: Ship['tuning'],
): number {
  return slingLong && slingPull > 0
    ? Math.max(slingReach, (speed * speed) / TUNING.longPull)
    : slingReach;
}

/**
 * What the line does for a ship at this speed through its gas, cu/s: it holds the circle and the speed, or pays out and
 * takes speed until it holds, or parts. `long` is how far it is thrown. The engine of the ship is left out.
 */
export function slingAt(
  speed: number,
  tuning: Ship['tuning'],
  long = throwLength(speed, tuning),
): 'holds' | 'pays' | 'parts' | 'none' {
  const { slingPull, slingParts, slingLeast } = tuning;
  if (slingPull <= 0 || speed < slingLeast) return 'none';
  const force = speed * speed;
  if (force <= slingPull * long) return 'holds';
  // From tangent to tangent it swings out to where the work of the line is the speed that the ship has lost.
  const most = (2 * slingPull * long * slingParts * slingParts) / (slingParts + 1);
  return force < most ? 'pays' : 'parts';
}

/** Draws the anchor in, for whatever reason, and leaves the velocity as it is. */
export function endSling(s: Ship, cause: SlingEnd, tell: Tell<ShipEvent>): void {
  if (!s.sling) return;
  s.sling = null;
  s.slingWait = s.tuning.slingWait;
  tell({ type: 'slingEnd', cause });
}

/**
 * What the line does to the velocity in this step, last of all, so that it holds against every other push. It is no
 * spring: it pulls just so hard that the ship comes no farther out than the line is long. At its limit it pays out.
 * With `slingReturn` it also draws back in, and gives back that share of the speed which it took on the way out.
 */
export function swing(s: Ship, tell: Tell<ShipEvent>, dt: number): void {
  s.slingWait = Math.max(0, s.slingWait - dt);
  const { sling } = s;
  if (!sling) return;
  sling.pull = 0;
  const { slingPull, slingBurn, slingDry, slingReach, slingParts, slingReturn } = s.tuning;
  const { slip } = sling;
  const gas: Dir = [sling.gas[0] + slip[0], sling.gas[1] + slip[1], sling.gas[2] + slip[2]];
  const r: Dir = [s.x - sling.x, s.y - sling.y, s.z - sling.z];
  const u: Dir = [s.vx - gas[0], s.vy - gas[1], s.vz - gas[2]];
  sling.x += gas[0] * dt;
  sling.y += gas[1] * dt;
  sling.z += gas[2] * dt;
  const far = length(r);
  const out: Dir = [r[0] / far, r[1] / far, r[2] / far];
  const outward = dot(u, out);
  const speed = length(u);
  const round = Math.max(0, speed * speed - outward * outward) * dt * dt;
  const isSpring = slingReturn > 0;
  const long = isSpring ? slingReach : sling.length;
  // Along the line, how fast it may move for its step to end no farther out than the line is long.
  const most = (Math.sqrt(Math.max(0, long * long - round)) - far) / dt;
  const needed = Math.max(0, outward - most) / dt;
  const force = Math.min(needed, isSpring && outward < 0 ? slingReturn * slingPull : slingPull);
  const isPaid = pay(s, (force / slingBurn) * dt, tell);
  if (!isPaid && needed > slingDry) {
    endSling(s, 'dry', tell);
    return;
  }
  sling.pull = force;
  const { slingGrip } = s.tuning;
  if (slingGrip > 0) for (let i = 0; i < 3; i++) slip[i]! += (out[i]! * force * dt) / slingGrip;
  s.slingSeconds += dt;
  const v: Dir = [u[0], u[1], u[2]];
  for (let i = 0; i < 3; i++) v[i] = v[i]! - out[i]! * force * dt;
  // A step is a straight piece of the circle, which would make the very first one a hair faster.
  const after = length(v);
  const next = length([r[0] + v[0] * dt, r[1] + v[1] * dt, r[2] + v[2] * dt]);
  let kept = after > speed ? speed / after : 1;
  // The work of the line over just the way that the ship comes nearer or goes farther off, to the last digit.
  if (isSpring && after > 0) {
    kept = Math.sqrt(Math.max(0, speed * speed - 2 * force * (next - far))) / after;
  }
  s.vx = gas[0] + v[0] * kept;
  s.vy = gas[1] + v[1] * kept;
  s.vz = gas[2] + v[2] * kept;
  if (!isSpring && needed <= slingPull) return;
  sling.length = Math.max(long, next);
  if (sling.length >= slingParts * (sling.thrown ?? slingReach)) endSling(s, 'parted', tell);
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

/** To which side a line thrown now would go: a unit vector at right angles to the way through the gas. */
export function slingSide(s: Ship, input: ShipInput): Dir {
  return sideOf(s, unit([s.vx - s.gas[0], s.vy - s.gas[1], s.vz - s.gas[2]]), input);
}

/** A line that would be thrown now: how long, to which side, how the gas moves that it grips, and the speed through that. */
export interface Throw {
  long: number;
  side: Dir;
  gas: Dir;
  speed: number;
}

/** By the gas round the ship, or with `slingFling` by that where the knot lands, as far as somebody knows it. */
export function throwOf(s: Ship, input: ShipInput, gasAt?: GasAt): Throw {
  const by = (gas: Dir): Throw => {
    const u: Dir = [s.vx - gas[0], s.vy - gas[1], s.vz - gas[2]];
    const speed = length(u);
    return { long: throwLength(speed, s.tuning), side: sideOf(s, unit(u), input), gas, speed };
  };
  let now = by([...s.gas]);
  if (!s.tuning.slingFling || !gasAt) return now;
  const { step, most } = TUNING;
  for (let out = s.tuning.slingReach; out <= most; out += step) {
    const { side } = now;
    now = by(gasAt({ x: s.x + side[0] * out, y: s.y + side[1] * out, z: s.z + side[2] * out }));
    // In the step before it was still too short.
    if (now.long <= out) return { ...now, long: Math.max(now.long, out - step) };
  }
  return { ...now, long: most };
}

function throwAnchor(s: Ship, input: ShipInput, tell: Tell<ShipEvent>, gasAt?: GasAt): void {
  const { slingLeast, slingDry, slingLong } = s.tuning;
  const { speed, long, side, gas } = throwOf(s, input, gasAt);
  const why =
    s.slingWait > 0
      ? 'wait'
      : speed < slingLeast
        ? 'slow'
        : s.fuel <= 0 && (speed * speed) / long > slingDry
          ? 'dry'
          : null;
  if (why) {
    tell({ type: 'slingNo', why });
    return;
  }
  const at: Point = {
    x: s.x + side[0] * long,
    y: s.y + side[1] * long,
    z: s.z + side[2] * long,
  };
  s.sling = {
    ...{ ...at, length: long, pull: 0, gas: [...gas], slip: [0, 0, 0] },
    ...(slingLong && { thrown: long }),
  };
  s.slings += 1;
  tell({ type: 'sling', ...at });
}

/**
 * At right angles to the way: where the nose leans, else toward the goal, else over the roof. With a keel the nose leans
 * only for as long as the stick is held, so there the stick itself says where, also when both are pressed at once.
 */
function sideOf(s: Ship, way: Dir, { engine, pitch, yaw }: ShipInput): Dir {
  const least = sin((clamp(s.tuning.slingLean, 0, 90) * PI) / 180);
  const { goal, up, right } = s;
  const { keelBite, leadMost, dodgeMinStick } = s.tuning;
  const isSteadied = keelBite > 0 && leadMost > 0 && s.finOpen > 0 && engine === 'rocket';
  const stick: Dir | null =
    isSteadied && hypot(pitch, yaw) >= dodgeMinStick
      ? unit([
          pitch * up[0] + yaw * right[0],
          pitch * up[1] + yaw * right[1],
          pitch * up[2] + yaw * right[2],
        ])
      : null;
  const toGoal =
    goal && !s.tuning.slingRoof ? unit([goal.x - s.x, goal.y - s.y, goal.z - s.z]) : null;
  for (const lean of [stick, s.nose, toGoal, s.up, s.right]) {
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
