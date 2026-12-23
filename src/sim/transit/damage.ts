/** Everything that hurts: contacts, hull loss, heat and the hazards. Spec sections 8 and 9. */
import type { BodyKind, DamageCause, DeathCause, HazardSpec } from '@/contracts';
import { DT, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import { atan2, atanh, clamp, cos, hypot, sin, sinh, TAU, wrapPi } from '@/core/dmath';
import { addVel, betaOfP, subVel } from '@/core/lorentz';
import { BODY_STRIDE, RADIUS, surfaceBeta, VX, VY, X, Y } from './bodies';
import { ricochets, rideFlare, rideLight } from './mods';
import { loseRapidity, release, settleSpeed } from './motion';
import type { SimState } from './state';
import type { HungerTuning } from './v7';

const TUNING = {
  /** Gap left between the ship and a body it bounced off, su. */
  bounceGap: 0.05,
  /** Heat after touching a star. */
  burnHeat: 0.8,
  heatWarnings: [0.5, 0.8],
  /** Heat left after overheating has cost a hull pip, and the grace that follows. */
  heatAfterDamage: 0.5,
  heatInvulnSeconds: 0.5,
  /** Ploughing through a belt rock costs this fraction of a full crash's speed loss. */
  rockLossShare: 0.5,
};

const DAMAGE_CAUSE: Record<BodyKind, DamageCause> = {
  star: 'star',
  brownDwarf: 'star',
  whiteDwarf: 'star',
  neutronStar: 'star',
  blackHole: 'star',
  planet: 'planet',
  moon: 'planet',
  asteroid: 'asteroid',
  station: 'debris',
};

const bodyVel = { x: 0, y: 0 };
const vel = { x: 0, y: 0 };
const relVel = { x: 0, y: 0 };
const proper = { x: 0, y: 0 };

export function die(s: SimState, cause: DeathCause): void {
  s.mode = ShipMode.Dead;
  s.outcome = cause === 'hull' ? 'destroyed' : cause === 'horizon' ? 'swallowed' : 'starved';
  s.events.push({ type: 'death', cause });
}

function loseHull(s: SimState, amount: number, cause: DamageCause): void {
  s.res.hull = Math.max(0, s.res.hull - amount);
  s.damageTaken += amount;
  s.events.push({ type: 'damage', amount, cause, hull: s.res.hull });
}

/** The pantry is empty. Depending on the mode that means nothing, a hull pip for a small refill, or the end. */
export function starve(s: SimState): void {
  const { starveMode = 'death', starveRefill = 0 } = s.balance.hunger as HungerTuning;
  if (starveMode === 'off') return;
  if (starveMode === 'hull') {
    loseHull(s, 1, 'debris'); // the contracts have no cause for hunger
    s.res.snacks = starveRefill;
    if (s.res.hull > 0) return;
  }
  die(s, 'starved');
}

/** Damage from touching something solid. Bumpers absorb it. Only call this while not invulnerable. */
function crashDamage(s: SimState, amount: number, cause: DamageCause): void {
  if (s.bumpersLeft > 0) {
    s.bumpersLeft -= 1;
    s.events.push({ type: 'bumper', cause });
  } else {
    loseHull(s, amount, cause);
  }
  s.invuln = s.balance.transit.invulnSeconds;
}

/* ---------- bodies ---------- */

function bounce(s: SimState, body: number, dx: number, dy: number, d: number): void {
  const spec = s.spec.bodies[body]!;
  const b = s._bodies;
  const o = body * BODY_STRIDE;
  if (s.mode === ShipMode.Tethered) release(s, true);
  const nx = d > 0 ? dx / d : -sin(s.bearing);
  const ny = d > 0 ? dy / d : -cos(s.bearing);
  // A swelling star's surface pushes outward on top of the orbit. A shrinking one counts as still, or a
  // slow ship would bounce relative to a surface that draws back and keep flying inward.
  const swell = Math.max(0, surfaceBeta(s.spec, body, s.t));
  bodyVel.x = b[o + VX]! + swell * nx;
  bodyVel.y = b[o + VY]! + swell * ny;
  proper.x = s.px;
  proper.y = s.py;
  subVel(bodyVel, betaOfP(proper, vel), relVel);
  const into = relVel.x * nx + relVel.y * ny;
  if (into < 0) {
    relVel.x -= 2 * into * nx;
    relVel.y -= 2 * into * ny;
  }
  addVel(bodyVel, relVel, vel);
  const speed = hypot(vel.x, vel.y);
  const dirX = speed > 0 ? vel.x / speed : nx;
  const dirY = speed > 0 ? vel.y / speed : ny;
  const reflected = atanh(speed);
  const isFree = ricochets(s);
  const loss = isFree ? 0 : s.balance.transit.crashWLoss;
  const slowed = Math.max(s.balance.run.minW, reflected * (1 - loss));
  proper.x = dirX * sinh(slowed);
  proper.y = dirY * sinh(slowed);
  subVel(bodyVel, betaOfP(proper, vel), relVel);
  // A body that rams the ship from behind would catch it again next tick if the ship lost speed here,
  // and push it along, hit after hit. Then the ship keeps the reflected speed and gets away.
  const caught = relVel.x * nx + relVel.y * ny < 0;
  const p = sinh(caught ? reflected : slowed);
  s.px = dirX * p;
  s.py = dirY * p;
  settleSpeed(s);
  const radius = b[o + RADIUS]!;
  const gap = radius + SHIP_RADIUS_SU + TUNING.bounceGap;
  s.x = b[o + X]! + nx * gap;
  s.y = b[o + Y]! + ny * gap;
  s.events.push({
    type: 'collision',
    body,
    x: b[o + X]! + nx * radius,
    y: b[o + Y]! + ny * radius,
  });
  if (isFree) {
    s.events.push({ type: 'bumper', cause: DAMAGE_CAUSE[spec.kind] });
    s.invuln = s.balance.transit.invulnSeconds;
  } else if (s.invuln === 0) {
    crashDamage(s, spec.damage, DAMAGE_CAUSE[spec.kind]);
    if (spec.collide === 'burn') s.heat = Math.max(s.heat, TUNING.burnHeat);
  }
}

export function collideBodies(s: SimState): void {
  const specs = s.spec.bodies;
  const b = s._bodies;
  for (let i = 0; i < specs.length; i++) {
    const mode = specs[i]!.collide;
    if (mode === 'none') continue;
    const o = i * BODY_STRIDE;
    const dx = s.x - b[o + X]!;
    const dy = s.y - b[o + Y]!;
    const reach = b[o + RADIUS]! + SHIP_RADIUS_SU;
    const sq = dx * dx + dy * dy;
    if (sq > reach * reach) continue;
    if (mode === 'horizon') {
      die(s, 'horizon');
      return;
    }
    bounce(s, i, dx, dy, Math.sqrt(sq));
  }
}

/* ---------- hazards ---------- */

/** Applies every hazard and returns the heat they add, per second. `tPrev` is the time before this tick. */
export function applyHazards(s: SimState, tPrev: number): number {
  const hazards = s.spec.hazards;
  let heat = 0;
  let rockBase = 0;
  let flareBase = 0;
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i]!;
    const o = h.body * BODY_STRIDE;
    const dx = s.x - s._bodies[o + X]!;
    const dy = s.y - s._bodies[o + Y]!;
    const d = Math.sqrt(dx * dx + dy * dy);
    switch (h.kind) {
      case 'beam':
        beam(s, h, dx, dy, d);
        break;
      case 'flare':
        flare(s, h, i, flareBase, tPrev, dx, dy, d);
        flareBase += h.events.length;
        break;
      case 'belt':
        belt(s, h, rockBase, dx, dy, d);
        rockBase += h.rocks.length;
        break;
      case 'shell':
        heat += shell(s, h, i, dx, dy, d);
        break;
      case 'jet':
        heat += jet(s, h, dx, dy, d);
        break;
    }
  }
  return heat;
}

type Hazard<K extends HazardSpec['kind']> = Extract<HazardSpec, { kind: K }>;

function beam(s: SimState, h: Hazard<'beam'>, dx: number, dy: number, d: number): void {
  if (s.invuln > 0 || d < h.innerRadius || d > h.length || d === 0) return;
  const angle = atan2(dy, dx) - h.phase0 - h.angVel * s.t;
  const reach = h.halfWidth + SHIP_RADIUS_SU / d;
  for (let i = 0; i < h.count; i++) {
    if (Math.abs(wrapPi(angle - (i * TAU) / h.count)) > reach) continue;
    loseHull(s, h.damage, 'beam');
    s.stun = h.stunSeconds;
    s.invuln = s.balance.transit.invulnSeconds;
    s.events.push({ type: 'stun', seconds: h.stunSeconds });
    return;
  }
}

function flare(
  s: SimState,
  h: Hazard<'flare'>,
  hazard: number,
  flagBase: number,
  tPrev: number,
  dx: number,
  dy: number,
  d: number,
): void {
  const surface = s._bodies[h.body * BODY_STRIDE + RADIUS]!;
  for (let i = 0; i < h.events.length; i++) {
    const e = h.events[i]!;
    const warnAt = e.t0 - e.warn;
    // On the first tick, warnings that were due at or before t = 0 are given as well.
    if (s.t >= warnAt && (tPrev < warnAt || s.tick === 1)) {
      s.events.push({ type: 'flareWarn', hazard, event: i });
    }
    if (s.t < e.t0 || s.invuln > 0 || s._flareHit[flagBase + i] === 1) continue;
    const front = surface + e.speed * (s.t - e.t0);
    if (front > e.range) continue;
    if (Math.abs(d - front) > e.thickness / 2 + SHIP_RADIUS_SU) continue;
    if (Math.abs(wrapPi(atan2(dy, dx) - e.angle)) > e.halfWidth) continue;
    s._flareHit[flagBase + i] = 1;
    if (rideFlare(s)) continue;
    loseHull(s, h.damage, 'flare');
    s.invuln = s.balance.transit.invulnSeconds;
  }
}

function belt(
  s: SimState,
  h: Hazard<'belt'>,
  rockBase: number,
  dx: number,
  dy: number,
  d: number,
): void {
  for (let i = 0; i < h.rocks.length; i++) {
    const rock = h.rocks[i]!;
    const reach = rock.radius + SHIP_RADIUS_SU;
    // The distance to the rock is at least the difference in orbit radius. That rules out nearly all of them.
    if (Math.abs(d - rock.r) > reach || s.rockGone[rockBase + i] === 1) continue;
    const ratio = h.rRef / rock.r;
    const angle = rock.angle0 + h.dir * h.angVelRef * ratio * Math.sqrt(ratio) * s.t;
    const rx = dx - rock.r * cos(angle);
    const ry = dy - rock.r * sin(angle);
    if (rx * rx + ry * ry > reach * reach) continue;
    s.rockGone[rockBase + i] = 1;
    loseRapidity(s, s.balance.transit.crashWLoss * TUNING.rockLossShare);
    if (s.invuln === 0) crashDamage(s, h.damage, 'asteroid');
  }
}

function shell(
  s: SimState,
  h: Hazard<'shell'>,
  hazard: number,
  dx: number,
  dy: number,
  d: number,
): number {
  const front = h.speed * (s.t - h.t0);
  if (front <= 0 || front >= h.maxRadius || Math.abs(d - front) > h.thickness / 2) return 0;
  if (s.hazardFlag[hazard] === 0) {
    s.hazardFlag[hazard] = 1;
    // A tethered ship is held by its anchor: the shell washes over it and only the heat gets through.
    const kick = s.mode === ShipMode.Free && d > 0 ? h.kick : 0;
    if (kick !== 0) {
      s.px += (kick * dx) / d;
      s.py += (kick * dy) / d;
      settleSpeed(s);
    }
    s.events.push({ type: 'shellHit', hazard, kick });
  }
  return h.heat;
}

function jet(s: SimState, h: Hazard<'jet'>, dx: number, dy: number, d: number): number {
  if (s.mode !== ShipMode.Free || d < h.innerRadius || d > h.length) return 0;
  if (Math.abs(wrapPi(atan2(dy, dx) - h.angle)) > h.halfWidth) return 0;
  const push = h.dwPerSecond * Math.sqrt(1 + s.px * s.px + s.py * s.py) * DT;
  s.px += push * cos(h.angle);
  s.py += push * sin(h.angle);
  settleSpeed(s);
  return h.heatRate;
}

/* ---------- heat ---------- */

/** `hazardHeat` comes from `applyHazards`, `heatBefore` is the heat at the start of the tick. */
export function updateHeat(s: SimState, hazardHeat: number, heatBefore: number): void {
  const specs = s.spec.bodies;
  const b = s._bodies;
  let input = hazardHeat;
  for (let i = 0; i < specs.length; i++) {
    const zone = specs[i]!.heat;
    if (zone === null) continue;
    const o = i * BODY_STRIDE;
    const dx = s.x - b[o + X]!;
    const dy = s.y - b[o + Y]!;
    const sq = dx * dx + dy * dy;
    if (sq >= zone.radius * zone.radius) continue;
    const depth = clamp((zone.radius - Math.sqrt(sq)) / (zone.radius - b[o + RADIUS]!), 0, 1);
    input += zone.rate * depth;
    rideLight(s, depth);
  }
  if (input > 0) s.heat += input * s.stats.heatMul * DT;
  else s.heat = Math.max(0, s.heat - s.balance.transit.heatCoolPerSecond * DT);
  for (let i = 0; i < TUNING.heatWarnings.length; i++) {
    const level = TUNING.heatWarnings[i]!;
    if (heatBefore < level && s.heat >= level) s.events.push({ type: 'heatWarning', level });
  }
  if (s.heat >= 1) {
    loseHull(s, 1, 'heat');
    s.heat = TUNING.heatAfterDamage;
    s.invuln = Math.max(s.invuln, TUNING.heatInvulnSeconds);
  }
}
