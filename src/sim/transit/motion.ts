/** Ship kinematics: speed bookkeeping, force fields, the tether. Spec sections 5 and 6. */
import type { ReleasePreview, SlingQuality, SystemSpec, TransitState } from '@/contracts';
import { C_SU, DT, ShipMode } from '@/contracts';
import { asinh, atan2, atanh, clamp, cos, hypot, log, sin, sinh, TAU, tanh } from '@/core/dmath';
import { addVel, betaOfP, pOfBeta, subVel } from '@/core/lorentz';
import { perkFired } from '../mods';
import { BODY_STRIDE, PULSE, VX, VY, X, Y } from './bodies';
import { chainCatch, chainRelease, keepWinding, pullLine, startPull, whipGain } from './mods';
import type { SimState } from './state';

const TUNING = {
  /** Slowest body-frame rapidity on a tether, so a ship that matched the body's speed still swings. */
  minWRel: 0.02,
  /** Relative speed this close to radial (as a fraction of the distance) swings counter-clockwise. */
  radialEps: 1e-9,
  /** A sling needs at least this much possible gain to be graded better than ok. */
  minPossibleGain: 1e-6,
  /** A perfect release only counts as one of the run's perfects if it gained at least this much. */
  minPerfectGain: 0.01,
  /** By itself the line stops this far out, as a multiple of the radius of the body's heat zone. */
  heatMargin: 1.05,
  /** Losses smaller than this are rounding: a swing around a body at rest must not be graded bad. */
  dwNoise: 1e-9,
  /** A boost on a tether shortens the line by this share at once, when the balance does not say. */
  boostReel: 0.2,
  /** Share of the wind-up kept, by quality, when the balance does not say. */
  windKeep: [1, 0.6, 0.3, 0],
  /** A body with less than this much sweep left (rad) cannot be grabbed again. */
  minSweepLeft: 0.05,
};

/* Scratch vectors, so that nothing here allocates. */
const bodyVel = { x: 0, y: 0 };
const vel = { x: 0, y: 0 };
const relVel = { x: 0, y: 0 };
const proper = { x: 0, y: 0 };
/** Filled by refreshRelease: the grade, the share of wind-up kept, and the gain before any limit. */
const exit = { quality: 'ok' as SlingQuality, keep: 0, gain: 0, whip: 0 };

/** In the order of `balance.transit.windKeep`. */
const QUALITIES: readonly SlingQuality[] = ['perfect', 'good', 'ok', 'bad'];

/** Call after changing (px, py): applies the rapidity floor and cap and refreshes w and bearing. */
export function settleSpeed(s: SimState): void {
  const run = s.balance.run;
  const m = hypot(s.px, s.py);
  if (m >= s._pMax) {
    const k = s._pMax / m;
    s.px *= k;
    s.py *= k;
    s.w = run.maxW;
  } else if (m > s._pMin) {
    s.w = asinh(m);
  } else {
    if (m > 0) {
      const k = s._pMin / m;
      s.px *= k;
      s.py *= k;
    } else {
      // Dead stop: carry on in the last known direction.
      s.px = s._pMin * sin(s.bearing);
      s.py = s._pMin * cos(s.bearing);
    }
    s.w = run.minW;
  }
  s.bearing = atan2(s.px, s.py);
}

/** Changes the speed of a free ship and keeps its direction. */
export function setRapidity(s: SimState, w: number): void {
  const k = sinh(w) / hypot(s.px, s.py);
  s.px *= k;
  s.py *= k;
  settleSpeed(s);
}

/** Takes away a fraction of the rapidity. On a tether the loss falls on the swing itself. */
export function loseRapidity(s: SimState, fraction: number): void {
  if (s.mode === ShipMode.Tethered) {
    s.tWRel = clampWRel(s, s.tWRel * (1 - fraction));
    refreshRelease(s);
  } else {
    setRapidity(s, Math.max(s.balance.run.minW, s.w * (1 - fraction)));
  }
}

export const clampWRel = (s: SimState, w: number): number =>
  clamp(w, TUNING.minWRel, s.balance.run.maxW);

/* ---------- force fields ---------- */

/**
 * Result of `sumFields`: acceleration of the proper velocity, the factor left after drag, and the
 * acceleration along the ship's own path that a solar sail makes of the wind.
 */
export const fieldSum = { ax: 0, ay: 0, keep: 1, along: 0 };

export function sumFields(
  spec: SystemSpec,
  bodies: Float64Array,
  x: number,
  y: number,
  t: number,
  sail = 0,
): void {
  let ax = 0;
  let ay = 0;
  let keep = 1;
  let along = 0;
  const fields = spec.fields;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]!;
    const o = f.body * BODY_STRIDE;
    const dx = x - bodies[o + X]!;
    const dy = y - bodies[o + Y]!;
    const d = Math.sqrt(dx * dx + dy * dy);
    let push = 0;
    switch (f.kind) {
      case 'gravity':
        if (d <= f.maxRadius) push = -f.mu / (d * d + f.soft * f.soft);
        break;
      case 'wind':
        if (d < f.radius) push = f.strength * (1 - d / f.radius);
        if (sail > 0) {
          along += sail * push;
          push = 0;
        }
        break;
      case 'drag':
        if (d >= f.inner && d <= f.outer) keep *= 1 - f.k * DT;
        break;
      case 'gwave':
        if (d <= f.radius) {
          push = f.amplitude * cos(2 * (atan2(dy, dx) - f.omega * t) + (TAU * d) / f.wavelength);
        }
        break;
    }
    if (push !== 0 && d > 0) {
      ax += (push * dx) / d;
      ay += (push * dy) / d;
    }
  }
  fieldSum.ax = ax;
  fieldSum.ay = ay;
  fieldSum.keep = keep;
  fieldSum.along = along;
}

/** What `fieldSum.along` multiplies the proper velocity by in one tick. Call after `sumFields`. */
export const sailFactor = (px: number, py: number): number =>
  fieldSum.along > 0 ? 1 + (fieldSum.along * DT) / hypot(px, py) : 1;

/* ---------- tether ---------- */

/**
 * The body whose ring the ship is deepest in, relative to the ring size, or -1. A body whose sweep is
 * used up does not count, so it never blocks the grab of another one.
 */
export function findAnchor(s: SimState): number {
  const specs = s.spec.bodies;
  const b = s._bodies;
  let best = -1;
  let bestShare = Infinity;
  for (let i = 0; i < specs.length; i++) {
    const anchor = specs[i]!.anchor;
    if (anchor === null || isUsedUp(s, i)) continue;
    const o = i * BODY_STRIDE;
    const dx = s.x - b[o + X]!;
    const dy = s.y - b[o + Y]!;
    const ring = anchor.ringRadius * s.stats.anchorRingMul;
    const sq = dx * dx + dy * dy;
    if (sq > ring * ring) continue;
    const d = Math.sqrt(sq);
    if (d < anchor.minRadius * b[o + PULSE]!) continue;
    if (d / ring < bestShare) {
      bestShare = d / ring;
      best = i;
    }
  }
  return best;
}

/**
 * The sweep limit is per visit: it only resets once the ship leaves the ring of the body it last held.
 * Otherwise letting go and grabbing again would extend a swing forever. Call on every Free tick.
 */
export function forgetSweep(s: SimState): void {
  if (s.sweepBody < 0) return;
  const o = s.sweepBody * BODY_STRIDE;
  const ring = s.spec.bodies[s.sweepBody]!.anchor!.ringRadius * s.stats.anchorRingMul;
  if (hypot(s.x - s._bodies[o + X]!, s.y - s._bodies[o + Y]!) > ring) s.sweepBody = -1;
}

/** True when this visit to the body has used up the tether's sweep. */
const isUsedUp = (s: SimState, body: number): boolean =>
  body === s.sweepBody && s.tSweep >= s.stats.maxTetherAngle - TUNING.minSweepLeft;

export function engage(s: SimState, body: number): void {
  const b = s._bodies;
  const o = body * BODY_STRIDE;
  const dx = s.x - b[o + X]!;
  const dy = s.y - b[o + Y]!;
  const d = Math.sqrt(dx * dx + dy * dy);
  bodyVel.x = b[o + VX]!;
  bodyVel.y = b[o + VY]!;
  proper.x = s.px;
  proper.y = s.py;
  subVel(bodyVel, betaOfP(proper, vel), relVel);
  const cross = dx * relVel.y - dy * relVel.x;
  s.tDir = Math.abs(cross) < TUNING.radialEps * d || cross > 0 ? 1 : -1;
  s.tWRel = clampWRel(s, atanh(hypot(relVel.x, relVel.y)));
  s.tRadius = d;
  s.tAngle = atan2(dy, dx);
  if (body !== s.sweepBody) {
    s.tSweep = 0;
    s.visitMinR = d;
  }
  s.windUp = 0;
  s._windCut = 0;
  s._kick = 0;
  s.sweepBody = -1;
  s._pullTimer = 0;
  s._surfBody = -1;
  s.tWIn = s.w;
  s.tBody = body;
  s.mode = ShipMode.Tethered;
  s.tethers += 1;
  chainCatch(s);
  s.anchorArmed = false;
  refreshRelease(s);
  s.events.push({ type: 'tetherEngage', body, radius: d, wRel: s.tWRel });
}

/** Lab-frame proper velocity of a release at body-frame rapidity `wRel`, into `proper`. Returns its rapidity. */
function exitAt(s: SimState, wRel: number): number {
  const o = s.tBody * BODY_STRIDE;
  const beta = tanh(wRel) * s.tDir;
  relVel.x = -sin(s.tAngle) * beta;
  relVel.y = cos(s.tAngle) * beta;
  bodyVel.x = s._bodies[o + VX]!;
  bodyVel.y = s._bodies[o + VY]!;
  pOfBeta(addVel(bodyVel, relVel, vel), proper);
  return asinh(hypot(proper.x, proper.y));
}

/**
 * What a swing that gained `gain` adds to the ship's speed. Every body pays its best swing once per stage, so
 * a better second try gets the difference and a spent body only turns the ship. A boost pays there too, as far
 * as the release keeps it.
 */
function payable(s: SimState, gain: number): number {
  return Math.max(gain - s.bodyBest[s.tBody]!, Math.min(gain, exit.keep * s._kick));
}

/**
 * While tethered, p, w and bearing are those of letting go now. The swing is graded without the wound-up
 * speed, and the grade decides how much of that speed is kept. An overheated line keeps none.
 * `forced`: the line is not let go by the player, so Whipcrack stays out of it.
 */
export function refreshRelease(s: SimState, forced = false, overheated = false): void {
  const wound = s.windUp - s._windCut;
  const plain = clampWRel(s, s.tWRel - wound);
  // The share of the body's own speed taken along, so neither the way in nor the speed limit matters.
  const taken = exitAt(s, plain) - plain;
  exit.quality = gradeSling(s, taken, atanh(hypot(bodyVel.x, bodyVel.y)));
  exit.keep = overheated
    ? 0
    : (s.balance.transit.windKeep ?? TUNING.windKeep)[QUALITIES.indexOf(exit.quality)]!;
  // At most the spin itself: something may have braked the ship to less than what it wound up.
  const sling = exitAt(s, Math.min(s.tWRel, plain + exit.keep * wound));
  exit.whip = exit.quality === 'perfect' && !forced ? whipGain(s) : 0;
  const free = sling + exit.whip;
  exit.gain = Math.max(0, free - s.tWIn) + exit.keep * s._windCut;
  s._medalGain = Math.max(0, exit.gain - s.bodyBest[s.tBody]!);
  const paid = Math.min(free, s.tWIn + payable(s, exit.gain));
  const scale = free > s.tWIn ? sinh(paid) / sinh(sling) : 1;
  s.px = proper.x * scale;
  s.py = proper.y * scale;
  settleSpeed(s);
}

/** Winds the ship up as much as shortening the line by a factor of e^`logShrink` does: more around a faster body. */
export function wind(s: SimState, logShrink: number): void {
  const o = s.tBody * BODY_STRIDE;
  const bodyW = atanh(hypot(s._bodies[o + VX]!, s._bodies[o + VY]!));
  const gain = s.balance.transit.windK * s.stats.windMul * bodyW * logShrink;
  const before = s.tWRel;
  s.tWRel = clampWRel(s, before + gain);
  s.windUp += gain;
  // Still counts for the medal if the release is a good one.
  s._windCut += Math.max(0, before + gain - s.balance.run.maxW);
}

/**
 * Sets the length of the line, between the anchor minimum and the ring. Every new smallest radius of the
 * visit winds the ship up, more around a faster body; the visit's record is kept over a re-grab, so the same stretch never pays twice.
 * The line to a dock keeps its length, or a ship that holds on to dock would wind past the docking speed.
 * The caller refreshes the release state afterwards.
 */
export function reelTo(s: SimState, radius: number): void {
  if (s.spec.dock?.body === s.tBody) return;
  const spec = s.spec.bodies[s.tBody]!;
  const o = s.tBody * BODY_STRIDE;
  const minRadius = spec.anchor!.minRadius * s._bodies[o + PULSE]!;
  const ring = spec.anchor!.ringRadius * s.stats.anchorRingMul;
  // A ship that decay has dragged below minRadius is not lifted out again: it is on its way in.
  const sinking = spec.decay !== null && s.tRadius < minRadius;
  const next = clamp(radius, sinking ? s.tRadius : minRadius, ring);
  if (next < s.visitMinR) {
    const shrink = Math.min(s.tRadius, s.visitMinR) / next;
    wind(s, log(shrink));
    s.visitMinR = next;
  }
  s.tRadius = next;
}

/**
 * Reels in by itself, faster or outward with the reel input (-1 to 1). By itself the line stops short of the
 * body's heat zone, and pays out to there when it starts inside: whoever just holds on is safe, and going
 * deeper for more is the player's choice.
 */
function reel(s: SimState, reelInput: number): void {
  const tune = s.balance.transit;
  const rate = (tune.reelAuto + tune.reelK * clamp(reelInput, -1, 1)) * s.stats.reelMul;
  const next = s.tRadius * (1 - rate * DT);
  const { heat, decay } = s.spec.bodies[s.tBody]!;
  const stop = heat === null || reelInput > 0 ? 0 : heat.radius * TUNING.heatMargin;
  if (s.tRadius >= stop) {
    reelTo(s, Math.max(next, stop));
  } else if (decay !== null) {
    reelTo(s, Math.max(next, s.tRadius)); // a black hole does not let go that easily
  } else {
    const out = Math.max(tune.reelAuto * s.stats.reelMul, -rate);
    reelTo(s, Math.min(stop, s.tRadius * (1 + out * DT)));
  }
}

/** Angular speed around the anchor, rad/s. */
export const tetherSpin = (s: SimState): number => (C_SU * tanh(s.tWRel)) / s.tRadius;

/** Moves the ship one tick around the body. The caller refreshes the release state afterwards. */
export function advanceTether(s: SimState, reelInput: number): void {
  const spec = s.spec.bodies[s.tBody]!;
  const o = s.tBody * BODY_STRIDE;
  const b = s._bodies;
  const minRadius = spec.anchor!.minRadius * b[o + PULSE]!;
  const spin = spec.spin;
  if (spin !== null && s.tRadius < spin.zoneRadius) {
    const depth = clamp((spin.zoneRadius - s.tRadius) / (spin.zoneRadius - minRadius), 0, 1);
    s.tWRel = clampWRel(s, s.tWRel + spin.sense * s.tDir * spin.rate * depth * DT);
  }
  const decay = spec.decay;
  if (decay !== null && s.tRadius < decay.iscoRadius) {
    const depth = clamp((decay.iscoRadius - s.tRadius) / (decay.iscoRadius - minRadius), 0, 1);
    s.tRadius -= decay.rate * depth * DT;
  }
  reel(s, reelInput);
  pullLine(s);
  keepWinding(s, minRadius);
  const turn = tetherSpin(s) * DT;
  s.tAngle += s.tDir * turn;
  s.tSweep += turn;
  moveToLine(s);
}

/** Puts the ship at the end of the line. */
function moveToLine(s: SimState): void {
  const o = s.tBody * BODY_STRIDE;
  s.x = s._bodies[o + X]! + s.tRadius * cos(s.tAngle);
  s.y = s._bodies[o + Y]! + s.tRadius * sin(s.tAngle);
}

/** Best possible release rapidity from the current circle at body-frame rapidity `wRel`. Sets `bodyVel`. */
function bestRelease(s: SimState, wRel: number): number {
  const o = s.tBody * BODY_STRIDE;
  bodyVel.x = s._bodies[o + VX]!;
  bodyVel.y = s._bodies[o + VY]!;
  const run = s.balance.run;
  return clamp(wRel + atanh(hypot(bodyVel.x, bodyVel.y)), run.minW, run.maxW);
}

function gradeSling(s: SimState, taken: number, possible: number): SlingQuality {
  if (taken < -TUNING.dwNoise) return 'bad';
  // Around a body at rest there is nothing to aim for. That is not bad, but no feat either.
  if (possible <= TUNING.minPossibleGain) return 'ok';
  const share = taken / possible;
  const t = s.balance.transit;
  if (share >= t.qualityPerfect) return 'perfect';
  if (share >= t.qualityGood) return 'good';
  return share >= t.qualityOk ? 'ok' : 'bad';
}

/** The medal counts every body once, by the best swing around it, so going back and forth earns nothing. */
export function countEarned(s: SimState, body: number, gain: number): void {
  if (gain <= s.bodyBest[body]!) return;
  s.bodyBest[body] = gain;
  s.dwEarned = 0;
  for (const best of s.bodyBest) s.dwEarned += best;
}

/** Lets go. `forced`: not by the player's choice. `overheated`: because the sweep ran out. */
export function release(s: SimState, forced: boolean, overheated = false): void {
  refreshRelease(s, forced, overheated);
  const { quality, gain, whip } = exit;
  const dw = s.w - s.tWIn;
  s.bestSling = Math.max(s.bestSling, dw);
  if (dw > 0) s.dwGained += dw;
  countEarned(s, s.tBody, gain);
  if (whip > 0 && dw >= TUNING.minPerfectGain) perkFired(s, 'whipcrack');
  s.cooldown = s.balance.transit.tetherCooldown;
  s.sweepBody = s.tBody;
  chainRelease(s, forced);
  s.mode = ShipMode.Free;
  if (quality === 'perfect' && dw >= TUNING.minPerfectGain) s.perfects += 1;
  s.events.push({
    type: 'tetherRelease',
    body: s.tBody,
    dw,
    w: s.w,
    bearing: s.bearing,
    forced,
    quality,
  });
}

export function releasePreview(state: TransitState, out: ReleasePreview): boolean {
  const s = state as SimState;
  if (s.mode !== ShipMode.Tethered) return false;
  out.w = s.w;
  out.dw = s.w - s.tWIn;
  out.bearing = s.bearing;
  const best = Math.min(s.balance.run.maxW, bestRelease(s, s.tWRel) + whipGain(s));
  out.wBest = best > s.tWIn ? s.tWIn + payable(s, best - s.tWIn) : best;
  // Around a body at rest every direction is as good as the current one.
  const atRest = bodyVel.x === 0 && bodyVel.y === 0;
  out.bearingBest = atRest ? s.bearing : atan2(bodyVel.x, bodyVel.y);
  return true;
}

/** Spends one boost charge. Deep in a well it is worth up to `oberthCap` times as much. Spec section 7. */
export function fireBoost(s: SimState): void {
  s.res.boost -= 1;
  let oberth = 1;
  let dw: number;
  if (s.mode === ShipMode.Tethered) {
    const anchor = s.spec.bodies[s.tBody]!.anchor!;
    const ring = anchor.ringRadius * s.stats.anchorRingMul;
    const min = anchor.minRadius * s._bodies[s.tBody * BODY_STRIDE + PULSE]!;
    const depth = clamp((ring - s.tRadius) / (ring - min), 0, 1);
    oberth = Math.min(s.stats.oberthCap, 1 + s.balance.transit.oberthK * depth);
    const before = s.tWRel;
    s.tWRel = clampWRel(s, before + s.stats.boostDw * oberth);
    dw = s.tWRel - before;
    s._kick += dw;
    s.windUp += dw; // kept only as well as the release is timed, like the wind-up from reeling
    const { boostReel } = s.balance.transit;
    // After the kick, so that the depth where the button was pressed decides what the charge is worth.
    reelTo(s, s.tRadius * (1 - (boostReel ?? TUNING.boostReel)));
    moveToLine(s);
    startPull(s);
  } else {
    const before = s.w;
    setRapidity(s, before + s.stats.boostDw);
    dw = s.w - before;
    s.dwGained += dw;
  }
  s.events.push({ type: 'boost', dw, oberth });
}
