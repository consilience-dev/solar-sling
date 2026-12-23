/** What the perks that change how the ship plays do in Transit (07-economy §4). Every hook is a no-op without its perk. */
import { DT, ShipMode } from '@/contracts';
import { exp, hypot, log } from '@/core/dmath';
import { mod, perkFired } from '../mods';
import { BODY_STRIDE, X, Y } from './bodies';
import { gain } from './collect';
import {
  clampWRel,
  countEarned,
  findAnchor,
  reelTo,
  refreshRelease,
  setRapidity,
  wind,
} from './motion';
import type { SimState } from './state';

const TUNING = {
  /** Afterburner: the line comes in over this many seconds, so that the ship glides past pickups instead of jumping. */
  pullSeconds: 0.2,
  /** Solar Sail: rapidity from being hit by a flare. */
  flareKick: 0.08,
  /** Solar Sail: rapidity per second at the surface of a hot body, falling to zero at the edge of its heat zone. */
  heatPush: 0.08,
  /** Gravity Surfer: share of the kick for grazing the ring. The rest is earned by passing closer. */
  surfEdgeShare: 0.4,
  /** Chain Lightning: seconds to catch the next ring, and catches in a row that give a boost charge. */
  linkSeconds: 1.5,
  linksPerCharge: 3,
  /** Timers below this are rounding left over from counting down in steps of DT. */
  timerSlack: 1e-9,
};

/** Speeds the ship up along its path, on a tether as faster swinging. */
function push(s: SimState, dw: number): void {
  if (s.mode === ShipMode.Tethered) {
    const spin = s.tWRel;
    s.tWRel = clampWRel(s, spin + dw);
    // Like a boost, it is no part of the swing, so a spent body pays it out too.
    s._kick += s.tWRel - spin;
    refreshRelease(s);
    return;
  }
  const before = s.w;
  setRapidity(s, before + dw);
  s.dwGained += s.w - before;
}

/** Cold Line: at its shortest the line keeps winding the ship up, slowly. A dock line never winds. */
export function keepWinding(s: SimState, minRadius: number): void {
  const cold = mod(s.stats, 'cold');
  if (cold > 0 && s.tRadius <= minRadius && s.spec.dock?.body !== s.tBody) wind(s, cold * DT);
}

/** Whipcrack: rapidity that a perfect release adds to the sling. */
export const whipGain = (s: SimState): number => mod(s.stats, 'whip') * s.windUp;

/** Ricochet Plating: true when this bounce is free. Uses the charge up. */
export function ricochets(s: SimState): boolean {
  if (s._ricochets <= 0 || s.invuln > 0) return false;
  s._ricochets -= 1;
  perkFired(s, 'ricochetPlating');
  return true;
}

/** Afterburner: a boost on the tether starts pulling the line in. */
export function startPull(s: SimState): void {
  if (mod(s.stats, 'after') <= 0) return;
  s._pullTimer = TUNING.pullSeconds;
  perkFired(s, 'afterburner');
}

/** Afterburner: one tick of the pull, down to the promised share of the line after `pullSeconds`. */
export function pullLine(s: SimState): void {
  if (s._pullTimer <= 0) return;
  const left = s._pullTimer - DT;
  s._pullTimer = left > TUNING.timerSlack ? left : 0;
  const share = 1 - mod(s.stats, 'after');
  reelTo(s, s.tRadius * exp((log(share) * DT) / TUNING.pullSeconds));
}

/** Solar Sail: rides a flare instead of being burned by it. Returns false without the perk. */
export function rideFlare(s: SimState): boolean {
  const sail = mod(s.stats, 'sail');
  if (sail <= 0) return false;
  push(s, sail * TUNING.flareKick);
  perkFired(s, 'solarSail');
  return true;
}

/** Solar Sail: starlight pushes harder the deeper the ship is in a heat zone (0 to 1). The heat still builds. */
export function rideLight(s: SimState, depth: number): void {
  const sail = mod(s.stats, 'sail');
  if (sail > 0) push(s, sail * TUNING.heatPush * depth * DT);
}

/** Gravity Surfer: call on every free tick. Pays when the ship leaves a ring it crossed without grabbing. */
export function surf(s: SimState): void {
  const strength = mod(s.stats, 'surf');
  if (strength <= 0) return;
  if (s._surfBody < 0) {
    const body = findAnchor(s);
    // A ring the ship is still leaving after a swing does not count.
    if (body < 0 || body === s.sweepBody) return;
    s._surfBody = body;
    s._surfDepth = 0;
  }
  const o = s._surfBody * BODY_STRIDE;
  const ring = s.spec.bodies[s._surfBody]!.anchor!.ringRadius * s.stats.anchorRingMul;
  const depth = 1 - hypot(s.x - s._bodies[o + X]!, s.y - s._bodies[o + Y]!) / ring;
  if (depth >= 0) {
    s._surfDepth = Math.max(s._surfDepth, depth);
    return;
  }
  const body = s._surfBody;
  s._surfBody = -1;
  const { surfEdgeShare } = TUNING;
  // A close pass is flying skill like a sling, so it counts for the medal, once per body.
  const kick = strength * (surfEdgeShare + (1 - surfEdgeShare) * s._surfDepth);
  // Like a sling, a body pays its best pass once.
  const paid = kick - s.bodyBest[body]!;
  if (paid <= 0) return;
  push(s, paid);
  countEarned(s, body, kick);
  perkFired(s, 'gravitySurfer');
}

/** Chain Lightning: letting go keeps the pickup combo alive for as long as the next catch may take. */
export function chainRelease(s: SimState, forced: boolean): void {
  if (mod(s.stats, 'chain') <= 0) return;
  // An overheated or knocked-off line is not a jump into the next ring.
  s._linkUntil = forced ? 0 : s.t + TUNING.linkSeconds;
  s._linkBody = s.tBody;
  if (!forced && s.combo > 0) s.comboTimer = Math.max(s.comboTimer, TUNING.linkSeconds);
}

/** Chain Lightning: call right after a grab. A quick catch by another ring is a link; a late one starts over. */
export function chainCatch(s: SimState): void {
  if (mod(s.stats, 'chain') <= 0) return;
  if (s.t > s._linkUntil + TUNING.timerSlack) {
    s._links = 0;
    return;
  }
  // Grabbing the same body again neither adds a link nor breaks the chain.
  if (s.tBody === s._linkBody) return;
  s._links += 1;
  perkFired(s, 'chainLightning');
  if (s.combo > 0) s.comboTimer = Math.max(s.comboTimer, s.balance.transit.comboWindow);
  if (s._links % TUNING.linksPerCharge === 0) gain(s, 'boost', 1);
}
