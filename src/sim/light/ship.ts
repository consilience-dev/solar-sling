import { asinh, cosh, sinh } from '@/core/dmath';
import { createShip, type Dir, SHIP_TUNING, STEP_SECONDS, steerShip } from '../flight/index';
import type { LightInput, LightShip, LightTuning } from './types';

export const LIGHT_TUNING: Readonly<LightTuning> = { light: 600, thrust: 120, reverse: 60 };

/** Turns like the ship on every other map, and does nothing else: no keel, no fuel, no push of its own. */
const HANDS = { ...SHIP_TUNING, entrySpeed: 0, thrust: 0, keelBite: 0 };
const nobody = () => {};

/** The level is rapidity counted in doublings: light from dead ahead is shifted by 2 to the power of it. */
export const properOf = (level: number): number => sinh(level * Math.LN2);
const sizeOf = ({ ux, uy, uz }: LightShip): number => Math.sqrt(ux * ux + uy * uy + uz * uz);
export const levelOf = (s: LightShip): number => asinh(sizeOf(s)) / Math.LN2;

/** Seconds outside for one second aboard. */
export const stretchOf = ({ ux, uy, uz }: LightShip): number =>
  Math.sqrt(1 + ux * ux + uy * uy + uz * uz);

/** Speed on the map, cu for each second outside. Never as much as `light`. */
export const speedOf = (s: LightShip, { light } = LIGHT_TUNING): number =>
  (light * sizeOf(s)) / stretchOf(s);

/** Cu of the map flown in each second aboard. This has no limit. */
export const paceOf = (s: LightShip, { light } = LIGHT_TUNING): number => light * sizeOf(s);

export function createLightShip(): LightShip {
  return {
    ...{ x: 0, y: 0, z: 0, ux: 0, uy: 0, uz: 0 },
    hands: createShip({ ...HANDS }),
    ...{ seconds: 0, outside: 0, thrust: 0, reverse: 0 },
  };
}

/** Sends the ship along the unit vector `way` at a level, its nose on the way and its hull at rest. */
export function setWay(s: LightShip, [x, y, z]: Readonly<Dir>, level: number): void {
  s.hands = createShip({ ...HANDS });
  s.hands.nose = [x, y, z];
  // Straight up on the map, less its part along the nose. A nose that is itself straight up keeps its old up.
  const across = Math.sqrt(x * x + z * z);
  if (across > 1e-6) s.hands.up = [(-x * y) / across, across, (-z * y) / across];
  const u = properOf(level);
  s.ux = x * u;
  s.uy = y * u;
  s.uz = z * u;
}

const clampUnit = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * One step of the ship's own clock. The push is along the nose as the crew has it, in the ship's frame, which is also
 * the frame of the picture. Seen from the map, the part of a push along the way counts for more by the stretch factor.
 */
export function stepLightShip(
  s: LightShip,
  input: LightInput,
  tuning: LightTuning = LIGHT_TUNING,
  dt = STEP_SECONDS,
): void {
  const { hands } = s;
  const { pitch, yaw, roll } = input;
  const still = { thrust: false, boost: false, dodge: false, dirX: 0, dirY: 0 } as const;
  steerShip(hands, { engine: 'rocket', pitch, yaw, roll, ...still }, nobody, dt);
  s.thrust = clampUnit(input.thrust);
  s.reverse = clampUnit(input.reverse);

  const push = ((s.thrust * tuning.thrust - s.reverse * tuning.reverse) / tuning.light) * dt;
  const [nx, ny, nz] = hands.nose;
  const before = stretchOf(s);
  const [ax, ay, az] = [s.ux, s.uy, s.uz];
  // Two speeds added as light speed has it: the ship's own, and the little that the push gave it in its own frame.
  const gained = sinh(push);
  const kept = cosh(push) + (gained * (ax * nx + ay * ny + az * nz)) / (1 + before);
  s.ux = ax * kept + gained * nx;
  s.uy = ay * kept + gained * ny;
  s.uz = az * kept + gained * nz;
  const flown = tuning.light * dt;
  // Half of the old speed and half of the new one.
  s.x += (flown * (ax + s.ux)) / 2;
  s.y += (flown * (ay + s.uy)) / 2;
  s.z += (flown * (az + s.uz)) / 2;
  s.seconds += dt;
  s.outside += (dt * (before + stretchOf(s))) / 2;
}
