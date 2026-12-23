/** One tick, in the order fixed by spec section 4. */
import type { TransitInput, TransitState } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { clamp, cos, sin } from '@/core/dmath';
import { writeBodies } from './bodies';
import { collectPickups, dock, scoop } from './collect';
import { applyHazards, collideBodies, die, updateHeat } from './damage';
import {
  advanceTether,
  engage,
  fieldSum,
  findAnchor,
  fireBoost,
  forgetSweep,
  isUsedUp,
  refreshRelease,
  release,
  settleSpeed,
  sumFields,
} from './motion';
import type { SimState } from './state';
import type { ReelInput } from './v7';

const TUNING = {
  /** Timers below this are rounding left over from counting down in steps of DT. */
  timerSlack: 1e-9,
  /** Loss of control when a tether overheats. */
  overheatStunSeconds: 0.3,
};

function countDown(seconds: number): number {
  const left = seconds - DT;
  return left > TUNING.timerSlack ? left : 0;
}

export function step(state: TransitState, input: TransitInput): void {
  const s = state as SimState;
  if (s.outcome !== null) return;
  const tPrev = s.t;
  const heatBefore = s.heat;
  s.events.length = 0;
  s.tick += 1;
  s.t += DT;
  s.cooldown = countDown(s.cooldown);
  s.invuln = countDown(s.invuln);
  s.stun = countDown(s.stun);

  const pressed = input.anchor && !s.anchorWasDown;
  const boost = input.boost && !s.boostWasDown && s.res.boost >= 1;
  if (!input.anchor) s.anchorArmed = false;

  if (s.mode === ShipMode.Tethered) {
    const overheated = input.anchor && s.tSweep >= s.stats.maxTetherAngle;
    if (!input.anchor || overheated || s.stun > 0) {
      // Before the bodies move: the player gets exactly the release that the last frame showed.
      if (overheated) s.events.push({ type: 'tetherOverheat', body: s.tBody });
      release(s, input.anchor, overheated);
      if (overheated) {
        s.stun = Math.max(s.stun, TUNING.overheatStunSeconds);
        s.events.push({ type: 'stun', seconds: TUNING.overheatStunSeconds });
      }
      if (boost) fireBoost(s);
      writeBodies(s.spec, s.t, s._bodies);
    } else {
      writeBodies(s.spec, s.t, s._bodies);
      advanceTether(s, (input as ReelInput).reel ?? 0);
      if (boost) fireBoost(s);
      refreshRelease(s);
    }
  } else {
    writeBodies(s.spec, s.t, s._bodies);
    forgetSweep(s);
    const engaged = tryEngage(s, input.anchor, pressed);
    if (boost) fireBoost(s);
    if (engaged) refreshRelease(s);
    else flyFree(s, input.steer);
  }

  collideBodies(s);
  if (s.outcome === null) {
    const hazardHeat = applyHazards(s, tPrev);
    updateHeat(s, hazardHeat, heatBefore);
    // Before docking and the rim, so that no ship leaves a system with an empty hull.
    if (s.res.hull <= 0) die(s, 'hull');
  }
  if (s.outcome === null) {
    collectPickups(s);
    scoop(s);
    dock(s);
  }

  if (s.mode !== ShipMode.Dead) runClocks(s);
  if (s.outcome === null && s.res.snacks <= 0) starve(s);
  if (
    s.outcome === null &&
    s.mode === ShipMode.Free &&
    s.x * s.x + s.y * s.y >= s.spec.radius * s.spec.radius
  ) {
    s.mode = ShipMode.Exited;
    s.outcome = 'exited';
    s.exitBearing = s.bearing;
    s.events.push({ type: 'exit', bearing: s.bearing, w: s.w });
  }

  s.anchorWasDown = input.anchor;
  s.boostWasDown = input.boost;
}

function tryEngage(s: SimState, anchor: boolean, pressed: boolean): boolean {
  if (s.stun === 0 && s.cooldown === 0 && (pressed || (anchor && s.anchorArmed))) {
    const body = findAnchor(s);
    if (body >= 0 && !isUsedUp(s, body)) {
      engage(s, body);
      return true;
    }
  }
  // Also when the press came during the cooldown or a stun: it is remembered, not swallowed.
  if (pressed) s.anchorArmed = true;
  return false;
}

function flyFree(s: SimState, steerInput: number): void {
  sumFields(s.spec, s._bodies, s.x, s.y, s.t);
  const steer = clamp(steerInput, -1, 1);
  if (steer !== 0 && s.stun === 0 && s.res.fuel > 0) steerShip(s, steer);
  s.px = (s.px + fieldSum.ax * DT) * fieldSum.keep;
  s.py = (s.py + fieldSum.ay * DT) * fieldSum.keep;
  settleSpeed(s);
  const move = (C_SU * DT) / Math.sqrt(1 + s.px * s.px + s.py * s.py);
  s.x += s.px * move;
  s.y += s.py * move;
}

function steerShip(s: SimState, steer: number): void {
  const tune = s.balance.transit;
  const rate = (tune.steerRate * s.stats.steerRateMul) / (1 + tune.steerMassK * s.w);
  const angle = -steer * rate * DT;
  const c = cos(angle);
  const n = sin(angle);
  const px = s.px;
  s.px = px * c - s.py * n;
  s.py = px * n + s.py * c;
  const burn = Math.abs(steer) * tune.steerFuelPerSecond * s.stats.fuelUseMul * DT;
  s.res.fuel = Math.max(0, s.res.fuel - burn);
  if (s.res.fuel === 0) s.events.push({ type: 'fuelEmpty' });
}

/** Settles an empty pantry by the stage's rule: nothing happens, it costs a hull pip, or the run ends. */
function starve(s: SimState): void {
  const { starveMode, starveRefill } = s.balance.hunger;
  if (starveMode === 'off') return;
  if (starveMode === 'death') {
    die(s, 'starved');
    return;
  }
  s.res.hull = Math.max(0, s.res.hull - 1);
  s.res.snacks = starveRefill;
  if (s.res.hull === 0) die(s, 'hull');
}

function runClocks(s: SimState): void {
  const shipSeconds = DT / Math.sqrt(1 + s.px * s.px + s.py * s.py);
  s.properSeconds += shipSeconds;
  const hunger = s.balance.hunger;
  if (hunger.starveMode === 'off') return;
  const before = s.res.snacks;
  const eaten = Math.min(before, hunger.transitRationsPerSecond * s.stats.hungerMul * shipSeconds);
  s.res.snacks = before - eaten;
  s.rationsUsed += eaten;
  if (before > hunger.lowThreshold && s.res.snacks <= hunger.lowThreshold) {
    s.events.push({ type: 'snacksLow', rations: s.res.snacks });
  }
}
