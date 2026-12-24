import { cos, PI } from '@/core/dmath';
import { pushShip } from './doors';
import type { Dir, Ship, ShipEvent, Tell } from './types';

/**
 * The ship's own force field, under its belly. It is elastic: it pushes back harder the more it is pressed. A soft
 * landing it absorbs, and the ship glides on it. A faster one bounces off, and a hard one goes through. It only
 * ever pushes away from a surface, so nothing is drawn in, and nobody gets faster on it.
 */

const TUNING = {
  /** A ship that moves away from the surface faster than this, cu/s, is not landing or gliding. */
  leaving: 5,
  /** In a glide it also resists being pressed quickly, 1/s, so that the ship settles and does not bob. */
  damp: 6,
  /** Pressed in by more than this share it stiffens. */
  stiff: 0.8,
};

/** A surface near the ship. */
export interface Ground {
  surface: number;
  /** From the surface to the middle of the ship, cu, and straight out of the surface to the side it is on. */
  height: number;
  normal: Readonly<Dir>;
}

/** What the field does over the ground that is there, if any. Call it once a step, before the ship moves. */
export function pressField(
  s: Ship,
  ground: Ground | null,
  tell: Tell<ShipEvent>,
  dt: number,
): void {
  const { fieldReach, fieldForce, fieldBounce, glideDrag, glideSeconds } = s.tuning;
  const leaving = ground ? out([s.vx, s.vy, s.vz], ground.normal) : 0;
  s.fieldPress = 0;
  if (!ground || !isBelly(s, ground) || ground.height >= fieldReach) {
    letGo(s);
    return;
  }
  const { surface, normal } = ground;
  if (s.landing !== 'none' && s.landed !== surface) letGo(s);
  if (s.landing === 'none') land(s, surface, -leaving);
  if (s.landing === 'none' || s.landing === 'through') return;

  s.fieldPress = Math.min(1, 1 - ground.height / fieldReach);
  const push = (fieldForce * s.fieldPress + stiffening(s)) * dt;
  if (s.landing === 'bounce') {
    const most = s.landedAt * fieldBounce;
    pushShip(s, (v) => add(v, normal, Math.min(push, Math.max(0, most - out(v, normal)))));
    if (leaving <= 0 && out([s.vx, s.vy, s.vz], normal) > 0) {
      s.bounces += 1;
      tell({ type: 'bounce', surface, x: s.x, y: s.y, z: s.z });
    }
    return;
  }
  if (leaving > TUNING.leaving) {
    letGo(s);
    return;
  }
  // It stops what comes in and gives none of it back.
  pushShip(s, (v) => {
    const closing = Math.max(0, -out(v, normal));
    add(v, normal, Math.min(push + TUNING.damp * closing * dt, closing));
    const up = out(v, normal);
    for (let i = 0; i < 3; i++) v[i] = v[i]! - (v[i]! - normal[i]! * up) * glideDrag * dt;
  });
  const before = s.glideTime;
  s.glideTime += dt;
  s.gliding = surface;
  if (before >= glideSeconds || s.glideTime < glideSeconds) return;
  s.glides += 1;
  tell({ type: 'glide', surface, x: s.x, y: s.y, z: s.z });
}

/** The last of its reach gives way least, as the hull is about to touch. */
function stiffening({ fieldPress, tuning }: Ship): number {
  const { fieldForce, fieldMost, fieldReach, radius } = tuning;
  const touching = 1 - radius / fieldReach;
  const share = Math.min(1, Math.max(0, (fieldPress - TUNING.stiff) / (touching - TUNING.stiff)));
  return Math.max(0, fieldMost - fieldForce * touching) * share * share;
}

/** The speed at which the ship comes in decides all, once, as it meets the field. */
function land(s: Ship, surface: number, closing: number): void {
  const landing = landingAt(closing, s.tuning);
  if (landing === 'none') return;
  s.landing = landing;
  s.landed = surface;
  s.landedAt = closing;
}

/** What becomes of a ship that comes to a surface at this speed, belly first. None of it when it moves away. */
export function landingAt(
  closing: number,
  { fieldSoft, fieldHard }: Pick<Ship['tuning'], 'fieldSoft' | 'fieldHard'>,
): Ship['landing'] {
  if (closing < -TUNING.leaving) return 'none';
  return closing < fieldSoft ? 'glide' : closing <= fieldHard ? 'bounce' : 'through';
}

function letGo(s: Ship): void {
  s.landing = 'none';
  s.landed = -1;
  s.gliding = -1;
  s.glideTime = 0;
}

export function isBelly({ up, tuning }: Readonly<Ship>, { normal }: Readonly<Ground>): boolean {
  return out(up, normal) >= cos((tuning.fieldCone * PI) / 180);
}

const out = (v: Readonly<Dir>, n: Readonly<Dir>): number => v[0] * n[0] + v[1] * n[1] + v[2] * n[2];

function add(v: Dir, n: Readonly<Dir>, by: number): void {
  v[0] += n[0] * by;
  v[1] += n[1] * by;
  v[2] += n[2] * by;
}
