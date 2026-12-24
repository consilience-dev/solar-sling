import { asinh, atan2 } from '@/core/dmath';
import {
  createLightShip,
  LIGHT_TUNING,
  properOf,
  pushAlong,
  pushOf,
  setWay,
  steerLightShip,
} from './ship';
import type { HolePass, LightInput, LightShip, LightTuning } from './types';

const TUNING = {
  /** The ship is set down so far from the hole, and the pass is over when it is so far away again, horizon radii. */
  start: 12,
  end: 13,
  /** Nearer than this nothing that the ship does could be seen from outside any more. */
  caught: 1.03,
  step: 1 / 120,
  /** A flight with hands off is followed no longer than this for its turn, s aboard. */
  longest: 400,
  /** Halvings of the aim in the search for a turn. */
  halvings: 40,
  /** Aims that hold every turn from a few degrees up, horizon radii. */
  aims: [2, 11.5] as const,
};

/** How the ship moves past someone who hangs still beside it there: the way it sees the sky and feels its engine. */
export interface LocalSpeed {
  ux: number;
  uy: number;
  uz: number;
}

/** Share of the far clock's rate that is left at `r` horizon radii, squared. */
const depth = (r: number): number => 1 - 1 / r;

/** From the speed on the map to the speed past someone who hangs still. Along the radius a map cu there is a longer way. */
export function localSpeed(s: LightShip, horizon: number, out: LocalSpeed): LocalSpeed {
  const r = Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z);
  return stretchRadius(s, r, s, 1 / Math.sqrt(depth(r / horizon)), out);
}

function stretchRadius(
  at: Pick<LightShip, 'x' | 'y' | 'z'>,
  r: number,
  u: LocalSpeed,
  by: number,
  out: LocalSpeed,
): LocalSpeed {
  const more = ((at.x * u.ux + at.y * u.uy + at.z * u.uz) / (r * r)) * (by - 1);
  const [ux, uy, uz] = [u.ux + at.x * more, u.uy + at.y * more, u.uz + at.z * more];
  out.ux = ux;
  out.uy = uy;
  out.uz = uz;
  return out;
}

const speed: LocalSpeed = { ux: 0, uy: 0, uz: 0 };

/** The level past someone who hangs still beside the ship. The hole raises it on the way in and takes it back. */
export function levelBeside(s: LightShip, horizon: number): number {
  const { ux, uy, uz } = localSpeed(s, horizon, speed);
  return asinh(Math.sqrt(ux * ux + uy * uy + uz * uz)) / Math.LN2;
}

/** Half a kick of the hole, for `flown` cu of light's way. Exact for a hole without spin, on the ship's own clock. */
function fall(s: LightShip, horizon: number, flown: number): void {
  const { x, y, z, ux, uy, uz } = s;
  const r2 = x * x + y * y + z * z;
  const [hx, hy, hz] = [y * uz - z * uy, z * ux - x * uz, x * uy - y * ux];
  const pull =
    ((horizon / 2) * flown * (1 + (3 * (hx * hx + hy * hy + hz * hz)) / r2)) / (r2 * Math.sqrt(r2));
  s.ux -= x * pull;
  s.uy -= y * pull;
  s.uz -= z * pull;
}

/**
 * On the way past a hole at a level, set down so that the hole alone turns it by `turn` degrees. The hole is at the
 * middle of the map, ahead of the ship and to its left, and the way lies level.
 */
export function createHolePass(horizon: number, level: number, turn: number): HolePass {
  const ship = createLightShip();
  setOnWay(ship, horizon, level, aimFor(horizon, level, turn));
  return { horizon, ship, topLevel: level, nearest: TUNING.start, turned: 0, end: null };
}

/** `aim`: how far beside the hole it would pass if the hole did not pull, horizon radii. */
function setOnWay(ship: LightShip, horizon: number, level: number, aim: number): void {
  const { start } = TUNING;
  const back = Math.sqrt(start * start - aim * aim);
  Object.assign(ship, { x: aim * horizon, y: 0, z: -back * horizon });
  // Level and way are those that someone hanging still there would see.
  setWay(ship, [0, 0, 1], level);
  const u: LocalSpeed = { ux: 0, uy: 0, uz: properOf(level) };
  stretchRadius(ship, start * horizon, u, Math.sqrt(depth(start)), ship);
}

/** The aim at which a ship with hands off is turned by so many degrees. */
function aimFor(horizon: number, level: number, turn: number): number {
  let near: number = TUNING.aims[0];
  let far: number = TUNING.aims[1];
  for (let i = 0; i < TUNING.halvings; i++) {
    const aim = (near + far) / 2;
    if (turnAt(horizon, level, aim) > turn) near = aim;
    else far = aim;
  }
  return far;
}

/** How far a ship with hands off is turned, degrees. Without end for one that is caught. */
function turnAt(horizon: number, level: number, aim: number): number {
  const ship = createLightShip();
  setOnWay(ship, horizon, level, aim);
  const pass: HolePass = { horizon, ship, topLevel: level, nearest: 0, turned: 0, end: null };
  for (let t = 0; t < TUNING.longest && !pass.end; t += TUNING.step)
    coast(pass, LIGHT_TUNING, TUNING.step);
  return pass.end === 'past' ? pass.turned : Number.POSITIVE_INFINITY;
}

/** One step of the ship's own clock past the hole. */
export function stepHolePass(
  p: HolePass,
  input: LightInput,
  tuning: LightTuning = LIGHT_TUNING,
  dt: number = TUNING.step,
): void {
  if (p.end) return;
  const { ship, horizon } = p;
  steerLightShip(ship, input, dt);
  const push = pushOf(ship, tuning) * dt;
  if (push !== 0) {
    const r = Math.sqrt(ship.x * ship.x + ship.y * ship.y + ship.z * ship.z);
    const by = 1 / Math.sqrt(depth(r / horizon));
    const u = stretchRadius(ship, r, ship, by, speed);
    pushAlong(u, ship.hands.nose, push);
    stretchRadius(ship, r, u, 1 / by, ship);
  }
  coast(p, tuning, dt);
}

function coast(p: HolePass, { light }: LightTuning, dt: number): void {
  const { ship, horizon } = p;
  const flown = light * dt;
  const [vx, vz] = [ship.ux, ship.uz];
  fall(ship, horizon, flown / 2);
  ship.x += ship.ux * flown;
  ship.y += ship.uy * flown;
  ship.z += ship.uz * flown;
  const r = Math.sqrt(ship.x * ship.x + ship.y * ship.y + ship.z * ship.z) / horizon;
  if (r < TUNING.caught) {
    p.end = 'caught';
    return;
  }
  fall(ship, horizon, flown / 2);
  const { ux, uy, uz } = localSpeed(ship, horizon, speed);
  const proper = Math.sqrt(ux * ux + uy * uy + uz * uz);
  ship.seconds += dt;
  ship.outside += (dt * Math.sqrt(1 + proper * proper)) / Math.sqrt(depth(r));
  p.topLevel = Math.max(p.topLevel, asinh(proper) / Math.LN2);
  p.nearest = Math.min(p.nearest || r, r);
  // Seen from above, with the hole to the left counted as a turn to the left.
  p.turned += (atan2(vx * ship.uz - vz * ship.ux, vx * ship.ux + vz * ship.uz) * 180) / Math.PI;
  const outward = ship.x * ship.ux + ship.y * ship.uy + ship.z * ship.uz;
  if (outward > 0 && r > TUNING.end) p.end = 'past';
}
