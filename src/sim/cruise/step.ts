import type { CruiseInput, CruiseState } from '@/contracts/cruise';
import type { DamageCause } from '@/contracts/events';
import type { Vec3 } from '@/contracts/math';
import type { ResourceKind, ShipStats } from '@/contracts/run';
import { C_CU, DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { cosh, exp, lerp, sinh, tanh } from '@/core/dmath';
import { mod, perkFired } from '../mods';
import { type Leg, ringRadiusOf } from './leg';
import {
  type CruiseSimState,
  dashStep,
  fullTurnRate,
  Graze,
  HazardFlag,
  RingState,
  setHeading,
  sideways,
  surgeOf,
} from './state';

const TUNING = {
  /** Flyby gain at the outer edge of the ring; the rest is earned by passing closer. */
  flybyEdgeShare: 0.4,
  /** Debris costs this fraction of the speed loss of a rogue body. */
  debrisWLossShare: 0.5,
  /**
   * A near miss is a pass this close to the surface of a rock without touching it, cu. Wide enough that a
   * pilot who aims for the middle of it and is off by a few cu is paid far more often than hurt.
   */
  grazeMargin: 18,
  /**
   * Speed gained by a near miss that all but scrapes the rock. The edge of the margin pays `flybyEdgeShare`
   * of it. Below the smallest flyby ring, and enough that shaving pays for the crashes it risks.
   */
  grazeDw: 0.04,
  /** The most that near misses pay on one leg, so that they never outpay the flyby rings. */
  grazeLegCap: 0.12,
  /** Stick deflection a dodge needs, so that its direction is meant. */
  dodgeMinStick: 0.3,
  /** Turn rates closer than this to their goal snap to it, rad/s. */
  settledRate: 1e-5,
  /** Wrecking Ball: every so many smashed rocks give a boost charge. */
  wrecksPerCharge: 3,
  heatDamage: 1,
  starveDamage: 1,
  heatAfterDamage: 0.5,
  /** Rising through these heat levels warns the player (same levels as Transit). */
  heatWarnings: [0.5, 0.8],
  /**
   * A ship that hits a rogue body dead centre is pushed at least this far off the axis (sine of the angle
   * to the heading), so that it slides around the body instead of being pinned to it.
   */
  minDeflection: 0.2,
  /** A tow never takes the last of the snacks: missing costs time, never the run. */
  towSnackReserve: 0.05,
};

const scratch: Vec3 = { x: 0, y: 0, z: 0 };

/** Advances exactly one tick. The numbered comments are the steps of 04-cruise-spec §3. */
export function step(s: CruiseState, input: CruiseInput): void {
  if (s.outcome !== null) return;
  const { leg, stats, balance } = s;

  // 1. Clock
  s.events.length = 0;
  s.tick += 1;
  s.t += DT;
  s.invuln = Math.max(0, s.invuln - DT);

  // 2. Steering. During a dash the stick belongs to the dash: a turn under way glides out, and flow is safe.
  updateDodge(s as CruiseSimState, input);
  const isDashing = s.dodgeTimer > 0;
  steer(s as CruiseSimState, input, isDashing ? 0 : stickMagnitude(input));

  // 3. Boost
  if (input.boost && !s.boostWasDown && s.res.boost >= 1) {
    s.res.boost -= 1;
    s.w = Math.min(balance.run.maxW, s.w + stats.boostDw);
    s.events.push({ type: 'boost', dw: stats.boostDw, oberth: 1 });
    (s as CruiseSimState)._surge = surgeOf(balance).seconds;
  }
  s.boostWasDown = input.boost;

  // 3a. Flow (the dodge half of this step is above)
  updateFlow(s as CruiseSimState, isDashing ? 0 : turnEffort(s as CruiseSimState));

  // 4. Move. The last tick is cut short at the far plane, so a leg is exactly `length` long.
  const { speedFloor } = balance.cruise;
  const px = s.x;
  const py = s.y;
  const pz = s.z;
  const beta = tanh(s.w);
  let distance = C_CU * (speedFloor + (1 - speedFloor) * beta) * DT * surge(s as CruiseSimState);
  let dash = isDashing ? dashStep(s.dodgeTimer, DT, balance) : 0;
  const dz = s.nz * distance + s.dodgeZ * dash;
  const reachesEnd = pz + dz >= leg.length;
  if (reachesEnd) {
    const share = (leg.length - pz) / dz;
    distance *= share;
    dash *= share;
  }
  s.x += s.nx * distance + s.dodgeX * dash;
  s.y += s.ny * distance + s.dodgeY * dash;
  s.z = reachesEnd ? leg.length : pz + dz;

  // 5. Clocks and hunger
  const dLy = (distance * leg.legLy) / leg.length;
  const dShipYears = dLy / sinh(s.w);
  s.shipYears += dShipYears;
  s.galaxyYears += dLy / beta;
  const flowHungerMul = s.flowActive ? balance.cruise.flowHungerMul : 1;
  eat(s, (dShipYears / leg.tauStarYears) * stats.hungerMul * flowHungerMul);
  if (s.res.snacks <= 0) goHungry(s);
  if (s.outcome !== null) return;

  // 6 to 8
  touchHazards(s);
  passFlybys(s, px, py, pz);
  collectPickups(s);
  crossRings(s, px, py, pz);

  // 9, 10. Endings
  if (s.z >= leg.length) arrive(s);
  else if (s.res.hull <= 0) {
    s.outcome = 'destroyed';
    s.events.push({ type: 'death', cause: 'hull' });
  }
}

/** Stick deflection, limited to the unit disc. */
function stickMagnitude({ yaw, pitch }: CruiseInput): number {
  return Math.min(1, Math.sqrt(yaw * yaw + pitch * pitch));
}

/** Counts the dodge timers down and starts a dash in the stick direction on a fresh press. */
function updateDodge(s: CruiseSimState, input: CruiseInput): void {
  const { dodgeSeconds, dodgeCooldown, dodgeRamSeconds } = s.balance.cruise;
  s.dodgeCooldown = Math.max(0, s.dodgeCooldown - DT);
  if (s._spareTimer > 0) {
    s._spareTimer = Math.max(0, s._spareTimer - DT);
    if (s._spareTimer === 0) s._spareDodges = mod(s.stats, 'dodge2');
  }
  s.dodgeTimer = Math.max(0, s.dodgeTimer - DT);
  s.ramTimer = Math.max(0, s.ramTimer - DT);
  const isDown = input.dodge === true;
  const isPressed = isDown && !s.dodgeWasDown;
  s.dodgeWasDown = isDown;
  if (!isPressed || s.dodgeCooldown > 0) return;
  if (!(stickMagnitude(input) >= TUNING.dodgeMinStick)) return;

  const { x, y, z } = sideways(s, input.yaw, input.pitch, scratch);
  const inv = 1 / Math.sqrt(x * x + y * y + z * z);
  s.dodgeX = x * inv;
  s.dodgeY = y * inv;
  // A dash never moves the ship back along the leg. It is not rescaled, so it gets shorter instead.
  s.dodgeZ = Math.max(0, z * inv);
  s.dodgeTimer = dodgeSeconds;
  if (s._spareDodges > 0) {
    s._spareDodges -= 1;
    s._spareTimer = dodgeCooldown;
    perkFired(s, 'doubleDodge');
  } else {
    s.dodgeCooldown = dodgeCooldown;
  }
  s.ramTimer = dodgeRamSeconds;
  s.events.push({ type: 'dodge', x: s.dodgeX, y: s.dodgeY, z: s.dodgeZ });
}

/** Speed factor of this tick: a boost pushes the ship ahead for a moment, fading evenly to nothing. */
function surge(s: CruiseSimState): number {
  if (s._surge <= 0) return 1;
  const { strength, seconds } = surgeOf(s.balance);
  const factor = 1 + (strength * s._surge) / seconds;
  s._surge = Math.max(0, s._surge - DT);
  return factor;
}

/** The reward for a ring, a flyby or a smashed rock. */
function resetDodge(s: CruiseState): void {
  s.dodgeCooldown = 0;
  (s as CruiseSimState)._spareTimer = 0;
  (s as CruiseSimState)._spareDodges = mod(s.stats, 'dodge2');
  s.events.push({ type: 'dodgeReset' });
}

function updateFlow(s: CruiseSimState, effort: number): void {
  const { flowSteerLimit, flowBreakSteer, flowBreakGrace } = s.balance.cruise;
  s._heavySteer = effort >= flowBreakSteer ? s._heavySteer + DT : 0;
  if (s._heavySteer > flowBreakGrace) breakFlow(s);
  else if (effort <= flowSteerLimit) buildFlow(s, s.flowTimer + DT);
}

function buildFlow(s: CruiseState, timer: number): void {
  const { flowDelay } = s.balance.cruise;
  s.flowTimer = timer;
  if (timer < flowDelay) return;
  if (!s.flowActive) {
    s.flowActive = true;
    s.events.push({ type: 'flowStart' });
  }
  s.bestFlow = Math.max(s.bestFlow, timer - flowDelay);
}

function breakFlow(s: CruiseState): void {
  if (s.flowActive) {
    s.events.push({ type: 'flowEnd', seconds: s.flowTimer - s.balance.cruise.flowDelay });
  }
  s.flowActive = false;
  s.flowTimer = 0;
}

/** Eases the turn rates toward what the stick asks for, then turns the heading by them. */
function steer(s: CruiseSimState, input: CruiseInput, deflection: number): void {
  const { steerFuelPerSecond, steerResponse } = s.balance.cruise;
  const canSteer = deflection > 0 && (steerFuelPerSecond === 0 || s.res.fuel > 0);
  let yawGoal = 0;
  let pitchGoal = 0;
  if (canSteer) {
    const { yaw, pitch } = input;
    const scale = (fullTurnRate(s) * deflection) / Math.sqrt(yaw * yaw + pitch * pitch);
    yawGoal = yaw * scale;
    pitchGoal = pitch * scale;
  }
  const blend = 1 - exp(-DT / steerResponse);
  s.yawRate = settle(s.yawRate + (yawGoal - s.yawRate) * blend, yawGoal);
  s.pitchRate = settle(s.pitchRate + (pitchGoal - s.pitchRate) * blend, pitchGoal);
  if (s.yawRate !== 0 || s.pitchRate !== 0) {
    const turn = sideways(s, s.yawRate * DT, s.pitchRate * DT, scratch);
    setHeading(s, s.nx + turn.x, s.ny + turn.y, s.nz + turn.z);
  }
  if (!canSteer || steerFuelPerSecond === 0) return;
  s.res.fuel -= deflection * steerFuelPerSecond * s.stats.fuelUseMul * DT;
  if (s.res.fuel <= 0) {
    s.res.fuel = 0;
    s.events.push({ type: 'fuelEmpty' });
  }
}

/** Ends the endless tail of an exponential, so that a ship left alone flies exactly straight again. */
function settle(rate: number, goal: number): number {
  return Math.abs(rate - goal) < TUNING.settledRate ? goal : rate;
}

/** How hard the ship is turning, as a share of its full turn rate. */
function turnEffort(s: CruiseSimState): number {
  const full = fullTurnRate(s);
  return full > 0 ? Math.sqrt(s.yawRate * s.yawRate + s.pitchRate * s.pitchRate) / full : 0;
}

function eat(s: CruiseState, rations: number): void {
  if (s.balance.hunger.starveMode === 'off') return;
  const { lowThreshold } = s.balance.hunger;
  const before = s.res.snacks;
  s.res.snacks -= rations;
  s.rationsUsed += rations;
  if (before > lowThreshold && s.res.snacks <= lowThreshold) {
    s.events.push({ type: 'snacksLow', rations: Math.max(0, s.res.snacks) });
  }
}

/** The pantry is empty: depending on the rules, nothing happens, it costs hull, or the run ends. */
function goHungry(s: CruiseState): void {
  const { starveMode, starveRefill } = s.balance.hunger;
  if (starveMode === 'off') return;
  s.res.snacks = 0;
  if (starveMode === 'hull') {
    s.res.snacks = starveRefill;
    s.res.hull = Math.max(0, s.res.hull - TUNING.starveDamage);
    s.damageTaken += TUNING.starveDamage;
    breakFlow(s);
    return;
  }
  s.outcome = 'starved';
  s.events.push({ type: 'death', cause: 'starved' });
}

function damageHull(s: CruiseState, amount: number, cause: DamageCause): void {
  s.res.hull = Math.max(0, s.res.hull - amount);
  s.damageTaken += amount;
  s.events.push({ type: 'damage', amount, cause, hull: s.res.hull });
  breakFlow(s);
}

/** Hull damage (unless shielded), speed loss and a fresh spell of invulnerability. */
function crash(s: CruiseState, damage: number, wLoss: number, cause: DamageCause): void {
  if (s.invuln <= 0) {
    if (s.bumpersLeft > 0) {
      s.bumpersLeft -= 1;
      s.events.push({ type: 'bumper', cause });
    } else {
      damageHull(s, damage, cause);
    }
  }
  s.w = Math.max(s.balance.run.minW, s.w * (1 - wLoss));
  s.invuln = s.balance.cruise.invulnSeconds;
}

function touchHazards(s: CruiseState): void {
  const { hazards } = s.leg as Leg;
  const { bounds } = (s as CruiseSimState)._hazards;
  const { crashWLoss, invulnSeconds } = s.balance.cruise;
  let heatInput = 0;
  for (let i = 0; i < hazards.length; i++) {
    const reach = bounds[3 * i + 2]!;
    const hz = bounds[3 * i]! + bounds[3 * i + 1]! * s.t;
    const dz = s.z - hz;
    if (dz > reach || dz < -reach) continue;
    const hazard = hazards[i]!;
    const hx = hazard.x + (hazard.vx ?? 0) * s.t;
    const hy = hazard.y + (hazard.vy ?? 0) * s.t;
    const dx = s.x - hx;
    const dy = s.y - hy;
    const d2 = dx * dx + dy * dy + dz * dz;
    switch (hazard.kind) {
      case 'dust':
        if (d2 < hazard.radius * hazard.radius) heatInput += hazard.heatRate;
        break;
      case 'darkCloud':
        if (d2 < hazard.radius * hazard.radius) {
          s.w = Math.max(s.balance.run.minW, s.w - hazard.dragK * DT);
        }
        break;
      case 'rogue':
        if (d2 <= reach * reach) {
          // Sliding along the surface is one crash however long it takes, so contact renews the protection.
          if (s.hazardFlag[i] === HazardFlag.Touched && s.invuln > 0) {
            s.invuln = invulnSeconds;
          } else {
            crash(s, hazard.damage, crashWLoss, 'rogue');
          }
          s.hazardFlag[i] = HazardFlag.Touched;
          pushOut(s, hx, hy, hz, reach);
        }
        break;
      case 'debris':
        if (d2 <= reach * reach && s.hazardFlag[i] === HazardFlag.Fresh) {
          s.hazardFlag[i] = HazardFlag.Spent;
          if (s.ramTimer > 0) demolish(s, i);
          else crash(s, hazard.damage, crashWLoss * TUNING.debrisWLossShare, 'debris');
        }
        break;
    }
  }
  updateHeat(s, heatInput > 0 ? heatInput * Math.sqrt(cosh(s.w)) * s.stats.dustMul : 0);
}

/** Dodging into debris smashes it for scrap. */
function demolish(s: CruiseState, hazard: number): void {
  s.collected.scrap += gain(s, 'scrap', s.balance.cruise.demolishScrap);
  s.demolished += 1;
  const wreck = mod(s.stats, 'wreck');
  if (wreck > 0) {
    s.w = Math.min(s.balance.run.maxW, s.w + wreck);
    if (s.demolished % TUNING.wrecksPerCharge === 0) s.collected.boost += gain(s, 'boost', 1);
    perkFired(s, 'wreckingBall');
  }
  s.events.push({ type: 'demolish', hazard });
  resetDodge(s);
}

/** Moves the ship to the surface of the rogue body at (hx, hy, hz), along the contact normal. */
function pushOut(s: CruiseState, hx: number, hy: number, hz: number, reach: number): void {
  let cx = s.x - hx;
  let cy = s.y - hy;
  let cz = s.z - hz;
  const inv = 1 / (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1);
  cx *= inv;
  cy *= inv;
  cz *= inv;
  // Split the normal into its part along the heading and the sideways rest.
  const along = cx * s.nx + cy * s.ny + cz * s.nz;
  let sx = cx - along * s.nx;
  let sy = cy - along * s.ny;
  let sz = cz - along * s.nz;
  const tilt = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (along <= 0 && tilt < TUNING.minDeflection) {
    if (tilt > 0) {
      sx /= tilt;
      sy /= tilt;
      sz /= tilt;
    } else {
      // Exactly dead centre: go around on the ship's right.
      const right = sideways(s, 1, 0, scratch);
      sx = right.x;
      sy = right.y;
      sz = right.z;
    }
    const side = TUNING.minDeflection;
    const back = -Math.sqrt(1 - side * side);
    cx = back * s.nx + side * sx;
    cy = back * s.ny + side * sy;
    cz = back * s.nz + side * sz;
  }
  s.x = hx + cx * reach;
  s.y = hy + cy * reach;
  s.z = hz + cz * reach;
}

function updateHeat(s: CruiseState, input: number): void {
  if (input <= 0) {
    s.heat = Math.max(0, s.heat - s.balance.cruise.heatCoolPerSecond * DT);
    return;
  }
  const before = s.heat;
  s.heat += input * DT;
  for (const level of TUNING.heatWarnings) {
    if (before < level && s.heat >= level) s.events.push({ type: 'heatWarning', level });
  }
  if (s.heat >= 1) {
    damageHull(s, TUNING.heatDamage, 'dust');
    s.heat = TUNING.heatAfterDamage;
  }
}

/**
 * Lateral distance at which a segment crosses the plane z = 0 going forward, or -1 if it does not. The ends
 * are given relative to the thing being passed, so that it may move too.
 */
function crossingDistance(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  if (az >= 0 || bz < 0) return -1;
  const f = az / (az - bz);
  const x = lerp(ax, bx, f);
  const y = lerp(ay, by, f);
  return Math.sqrt(x * x + y * y);
}

/**
 * Runs after all contacts, because a contact can push the ship across a plane or void the flyby.
 * A rogue body pays inside its ring. A rock pays for a near miss, see `passRock`.
 */
function passFlybys(s: CruiseState, px: number, py: number, pz: number): void {
  const { hazards } = s.leg as Leg;
  const before = s.t - DT;
  const { _hazards, _grazed } = s as CruiseSimState;
  const { bounds, payers } = _hazards;
  for (const i of payers) {
    // Most rocks are nowhere near: only one whose plane the ship crosses in this tick, or whose pass is
    // already being watched, can pay.
    const planeZ = bounds[3 * i]!;
    const drift = bounds[3 * i + 1]!;
    const crosses = pz < planeZ + drift * before && s.z >= planeZ + drift * s.t;
    if (!crosses && _grazed[i] !== Graze.Closing) continue;
    const hazard = hazards[i]!;
    if (s.hazardFlag[i] !== HazardFlag.Fresh) continue;
    const { x, y, z, vx = 0, vy = 0, vz = 0 } = hazard;
    const ax = px - x - vx * before;
    const ay = py - y - vy * before;
    const az = pz - z - vz * before;
    const bx = s.x - x - vx * s.t;
    const by = s.y - y - vy * s.t;
    const bz = s.z - z - vz * s.t;
    if (hazard.kind === 'debris') {
      passRock(s as CruiseSimState, i, hazard.radius + SHIP_RADIUS_CU, ax, ay, az, bx, by, bz);
      continue;
    }
    const rho = crossingDistance(ax, ay, az, bx, by, bz);
    if (rho <= hazard.radius + SHIP_RADIUS_CU) continue;
    if (hazard.kind !== 'rogue' || rho > hazard.flybyRadius) continue;
    const closeness = 1 - (rho - hazard.radius) / (hazard.flybyRadius - hazard.radius);
    const { flybyEdgeShare } = TUNING;
    const dw = hazard.flybyDw * (flybyEdgeShare + (1 - flybyEdgeShare) * closeness);
    s.w = Math.min(s.balance.run.maxW, s.w + dw);
    s.hazardFlag[i] = HazardFlag.Spent;
    s.events.push({ type: 'flyby', hazard: i, dw });
    resetDodge(s);
  }
}

/**
 * Follows the ship past a rock, one tick's movement (a to b, relative to the rock) at a time. The watch
 * starts on the tick the ship crosses the rock's plane and ends on the first tick that leaves the two
 * parting. Only then is the near miss judged, by the closest the ship came since the crossing, because
 * a pass that is still closing can end in a hit a few ticks later and a hit must not have paid first.
 * `reach` is the distance between centres at contact.
 *
 * No reward without the risk: no watch starts while the ship is shielded after a crash or dashing, when
 * touching the rock would have smashed it. A rock that is hit or smashed while watched is no longer
 * fresh, so `passFlybys` never comes back here for it.
 */
function passRock(
  s: CruiseSimState,
  hazard: number,
  reach: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): void {
  const stage = s._grazed[hazard];
  if (stage === Graze.Settled) return;
  let from = 0;
  if (stage === Graze.None) {
    if (az >= 0 || bz < 0 || s.invuln > 0 || s.ramTimer > 0) return;
    s._grazed[hazard] = Graze.Closing;
    from = az / (az - bz);
  }
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  if (bx * dx + by * dy + bz * dz < 0) return;
  // The closest point of this tick's movement, counted from the crossing on the tick of the crossing.
  const sx = ax + dx * from;
  const sy = ay + dy * from;
  const sz = az + dz * from;
  const dd = dx * dx + dy * dy + dz * dz;
  const along = dd > 0 ? Math.min(1 - from, Math.max(0, -(sx * dx + sy * dy + sz * dz) / dd)) : 0;
  const cx = sx + dx * along;
  const cy = sy + dy * along;
  const cz = sz + dz * along;
  s._grazed[hazard] = Graze.Settled;
  nearMiss(s, hazard, Math.sqrt(cx * cx + cy * cy + cz * cz) - reach);
}

/**
 * A rock passed with `gap` cu between hull and surface at the closest. Inside the margin it pays speed,
 * more the closer, and readies the dodge. Each rock is judged once and stays fresh, and a leg pays
 * `grazeLegCap` at most. After that a near miss still readies the dodge.
 */
function nearMiss(s: CruiseSimState, hazard: number, gap: number): void {
  const { flybyEdgeShare, grazeMargin, grazeDw, grazeLegCap } = TUNING;
  if (gap <= 0 || gap > grazeMargin) return;
  const closeness = 1 - gap / grazeMargin;
  const earned = grazeDw * (flybyEdgeShare + (1 - flybyEdgeShare) * closeness);
  const dw = Math.min(earned, grazeLegCap - s._grazePaid);
  if (dw > 0) {
    s._grazePaid += dw;
    s.w = Math.min(s.balance.run.maxW, s.w + dw);
    s.events.push({ type: 'flyby', hazard, dw });
  }
  resetDodge(s);
}

function capacity(stats: ShipStats, kind: ResourceKind): number {
  switch (kind) {
    case 'fuel':
      return stats.maxFuel;
    case 'snacks':
      return stats.maxSnacks;
    case 'boost':
      return stats.maxBoost;
    case 'hull':
      return stats.maxHull;
    default:
      return Infinity;
  }
}

/** Adds up to capacity and returns what fitted. */
function gain(s: CruiseState, kind: ResourceKind, amount: number): number {
  const added = Math.max(0, Math.min(amount, capacity(s.stats, kind) - s.res[kind]));
  s.res[kind] += added;
  return added;
}

function collectPickups(s: CruiseState): void {
  const { pickups } = s.leg;
  const { pickupRadiusScale, flowPickupMul } = s.balance.cruise;
  const magnet = s.flowActive ? Math.max(flowPickupMul, mod(s.stats, 'tail')) : 1;
  const reach = s.stats.pickupRadius * pickupRadiusScale * magnet + SHIP_RADIUS_CU;
  for (let i = 0; i < pickups.length; i++) {
    const pickup = pickups[i]!;
    const dz = s.z - pickup.z;
    if (dz > reach || dz < -reach || s.pickupTaken[i] === 1) continue;
    const dx = s.x - pickup.x;
    const dy = s.y - pickup.y;
    if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
    s.pickupTaken[i] = 1;
    s.pickupCount += 1;
    const { id, kind, x, y, z } = pickup;
    // Pickups pay whole units, as in Transit. Only a nearly full tank takes less.
    const amount = gain(s, kind, Math.max(1, Math.round(pickup.amount)));
    s.collected[kind] += amount;
    s.events.push({ type: 'pickup', kind, amount, id, x, y, z });
  }
}

function crossRings(s: CruiseState, px: number, py: number, pz: number): void {
  const leg = s.leg as Leg;
  const { destinations } = leg;
  let ring = 0;
  for (let d = 0; d < destinations.length; d++) {
    const { rings } = destinations[d]!;
    for (let k = 0; k < rings.length; k += 3, ring++) {
      if (s.ringState[ring] !== RingState.Pending) continue;
      const x = rings[k]!;
      const y = rings[k + 1]!;
      const z = rings[k + 2]!;
      const miss = crossingDistance(px - x, py - y, pz - z, s.x - x, s.y - y, s.z - z);
      if (miss < 0) continue;
      const ringRadius = ringRadiusOf(leg, k / 3, rings.length / 3);
      if (miss <= ringRadius) {
        s.ringState[ring] = RingState.Passed;
        passRing(s, d, k / 3, miss <= ringRadius * s.balance.cruise.cleanRingFraction);
      } else {
        s.ringState[ring] = RingState.Missed;
        s.events.push({ type: 'ringMiss', destination: d, index: k / 3 });
      }
    }
  }
}

function passRing(s: CruiseState, destination: number, index: number, clean: boolean): void {
  const { ringFuel, cleanRingFuel, flowDelay } = s.balance.cruise;
  gain(s, 'fuel', clean ? cleanRingFuel : ringFuel);
  s.events.push({ type: 'ringPass', destination, index, clean });
  if (clean) {
    const sim = s as CruiseSimState;
    sim._cleanRings[destination]! += 1;
    if (s.leg.destinations[destination]!.nodeId === s.targetNode) s.cleanRings += 1;
    // Flow won in a hard turn gets the full grace time, or it would end on the next tick.
    sim._heavySteer = 0;
    buildFlow(s, Math.max(s.flowTimer, flowDelay));
  }
  resetDodge(s);
}

function arrive(s: CruiseState): void {
  const { destinations } = s.leg;
  let best = 0;
  let bestRatio = Infinity;
  let bestRing = 0;
  let firstRing = 0;
  for (let d = 0; d < destinations.length; d++) {
    const destination = destinations[d]!;
    const dx = s.x - destination.x;
    const dy = s.y - destination.y;
    const miss = Math.sqrt(dx * dx + dy * dy);
    const ratio = miss / destination.captureRadius;
    if (ratio < bestRatio) {
      best = d;
      bestRatio = ratio;
      bestRing = firstRing;
      s.missDistance = miss;
    }
    firstRing += destination.rings.length / 3;
  }

  const destination = destinations[best]!;
  s.arrivedNode = destination.nodeId;
  s.cleanRings = (s as CruiseSimState)._cleanRings[best]!;
  s.towed = bestRatio > 1;
  if (s.towed) {
    const { towRations, missRationsPerRadius } = s.balance.hunger;
    const charge = Math.min(towRations, missRationsPerRadius * (bestRatio - 1)) * s.stats.hungerMul;
    eat(s, Math.min(charge, Math.max(0, s.res.snacks - TUNING.towSnackReserve)));
  } else {
    const count = destination.rings.length / 3;
    let passed = 0;
    for (let k = 0; k < count; k++) {
      if (s.ringState[bestRing + k] === RingState.Passed) passed += 1;
    }
    s.entryQuality = count > 0 ? passed / count : 0;
  }
  s.outcome = 'arrived';
  const { arrivedNode: nodeId, entryQuality, missDistance, towed } = s;
  s.events.push({ type: 'arrive', nodeId, entryQuality, missDistance, towed });
}
