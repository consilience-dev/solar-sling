import type { CruiseHazard, CruiseInput, CruiseState } from '@/contracts/cruise';
import type { DamageCause } from '@/contracts/events';
import type { ResourceKind, ShipStats } from '@/contracts/run';
import { C_CU, DT, SHIP_RADIUS_CU } from '@/contracts/units';
import { cosh, lerp, sinh, tanh } from '@/core/dmath';
import { HazardFlag, RingState, setHeading } from './state';

const TUNING = {
  /** Flyby gain at the outer edge of the ring; the rest is earned by passing closer. */
  flybyEdgeShare: 0.4,
  /** Debris costs this fraction of the speed loss of a rogue body. */
  debrisWLossShare: 0.5,
  ringFuel: 1,
  heatDamage: 1,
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

type Rogue = Extract<CruiseHazard, { kind: 'rogue' }>;

/** Advances exactly one tick. The numbered comments are the steps of 04-cruise-spec §3. */
export function step(s: CruiseState, input: CruiseInput): void {
  if (s.outcome !== null) return;
  const { leg, stats, balance } = s;

  // 1. Clock
  s.events.length = 0;
  s.tick += 1;
  s.t += DT;
  s.invuln = Math.max(0, s.invuln - DT);

  // 2, 3. Controls
  steer(s, input.yaw, input.pitch);
  if (input.boost && !s.boostWasDown && s.res.boost >= 1) {
    s.res.boost -= 1;
    s.w = Math.min(balance.run.maxW, s.w + stats.boostDw);
    s.events.push({ type: 'boost', dw: stats.boostDw, oberth: 1 });
  }
  s.boostWasDown = input.boost;

  // 4. Move. The last tick is cut short at the far plane, so a leg is exactly `length` long.
  const { speedFloor } = balance.cruise;
  const px = s.x;
  const py = s.y;
  const pz = s.z;
  let distance = C_CU * (speedFloor + (1 - speedFloor) * tanh(s.w)) * DT;
  const reachesEnd = pz + s.nz * distance >= leg.length;
  if (reachesEnd) distance = (leg.length - pz) / s.nz;
  s.x += s.nx * distance;
  s.y += s.ny * distance;
  s.z = reachesEnd ? leg.length : pz + s.nz * distance;

  // 5. Clocks and hunger
  const dLy = (distance * leg.legLy) / leg.length;
  const dShipYears = dLy / sinh(s.w);
  s.shipYears += dShipYears;
  s.galaxyYears += dLy / tanh(s.w);
  eat(s, (dShipYears / leg.tauStarYears) * stats.hungerMul);
  if (s.res.snacks <= 0) {
    s.res.snacks = 0;
    s.outcome = 'starved';
    s.events.push({ type: 'death', cause: 'starved' });
    return;
  }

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

function steer(s: CruiseState, yawInput: number, pitchInput: number): void {
  const length = Math.sqrt(yawInput * yawInput + pitchInput * pitchInput);
  if (!(length > 0) || s.res.fuel <= 0) return;
  const { steerRate, steerMassK, steerFuelPerSecond } = s.balance.cruise;
  const scale = length > 1 ? 1 / length : 1;
  const angle = ((steerRate * s.stats.steerRateMul) / (1 + steerMassK * s.w)) * DT;
  const yaw = yawInput * scale * angle;
  const pitch = pitchInput * scale * angle;
  // right = (rx, 0, rz) and up = n x right. The forward cone keeps the horizontal part of n above zero.
  const inv = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
  const rx = s.nz * inv;
  const rz = -s.nx * inv;
  setHeading(
    s,
    s.nx + yaw * rx + pitch * s.ny * rz,
    s.ny + pitch * (s.nz * rx - s.nx * rz),
    s.nz + yaw * rz - pitch * s.ny * rx,
  );
  s.res.fuel -= length * scale * steerFuelPerSecond * s.stats.fuelUseMul * DT;
  if (s.res.fuel <= 0) {
    s.res.fuel = 0;
    s.events.push({ type: 'fuelEmpty' });
  }
}

function eat(s: CruiseState, rations: number): void {
  const { lowThreshold } = s.balance.hunger;
  const before = s.res.snacks;
  s.res.snacks -= rations;
  s.rationsUsed += rations;
  if (before > lowThreshold && s.res.snacks <= lowThreshold) {
    s.events.push({ type: 'snacksLow', rations: Math.max(0, s.res.snacks) });
  }
}

function damageHull(s: CruiseState, amount: number, cause: DamageCause): void {
  s.res.hull = Math.max(0, s.res.hull - amount);
  s.damageTaken += amount;
  s.events.push({ type: 'damage', amount, cause, hull: s.res.hull });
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
  const { hazards } = s.leg;
  const { crashWLoss } = s.balance.cruise;
  let heatInput = 0;
  for (let i = 0; i < hazards.length; i++) {
    const hazard = hazards[i]!;
    const reach = hazard.radius + SHIP_RADIUS_CU;
    const dz = s.z - hazard.z;
    if (dz > reach || dz < -reach) continue;
    const dx = s.x - hazard.x;
    const dy = s.y - hazard.y;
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
          // Sliding along the surface is one crash, not one per tick.
          if (s.hazardFlag[i] !== HazardFlag.Touched || s.invuln <= 0) {
            crash(s, hazard.damage, crashWLoss, 'rogue');
          }
          s.hazardFlag[i] = HazardFlag.Touched;
          pushOut(s, hazard, reach);
        }
        break;
      case 'debris':
        if (d2 <= reach * reach && s.hazardFlag[i] === HazardFlag.Fresh) {
          crash(s, hazard.damage, crashWLoss * TUNING.debrisWLossShare, 'debris');
          s.hazardFlag[i] = HazardFlag.Spent;
        }
        break;
    }
  }
  updateHeat(s, heatInput * Math.sqrt(cosh(s.w)) * s.stats.dustMul);
}

/** Moves the ship to the surface of a rogue body, along the contact normal. */
function pushOut(s: CruiseState, rogue: Rogue, reach: number): void {
  let cx = s.x - rogue.x;
  let cy = s.y - rogue.y;
  let cz = s.z - rogue.z;
  const inv = 1 / (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1);
  cx *= inv;
  cy *= inv;
  cz *= inv;
  // Split the normal into its part along the heading and the sideways rest.
  const along = cx * s.nx + cy * s.ny + cz * s.nz;
  let sx = cx - along * s.nx;
  let sy = cy - along * s.ny;
  let sz = cz - along * s.nz;
  const sideways = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (along <= 0 && sideways < TUNING.minDeflection) {
    if (sideways > 0) {
      sx /= sideways;
      sy /= sideways;
      sz /= sideways;
    } else {
      // Exactly dead centre: go around on the ship's right.
      const horizontal = 1 / Math.sqrt(s.nx * s.nx + s.nz * s.nz);
      sx = s.nz * horizontal;
      sy = 0;
      sz = -s.nx * horizontal;
    }
    const side = TUNING.minDeflection;
    const back = -Math.sqrt(1 - side * side);
    cx = back * s.nx + side * sx;
    cy = back * s.ny + side * sy;
    cz = back * s.nz + side * sz;
  }
  s.x = rogue.x + cx * reach;
  s.y = rogue.y + cy * reach;
  s.z = rogue.z + cz * reach;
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
 * Lateral distance from (x, y) at the moment the segment from (px, py, pz) to the ship crosses the plane
 * at `z`, or -1 if it does not cross it going forward.
 */
function crossingDistance(
  s: CruiseState,
  px: number,
  py: number,
  pz: number,
  x: number,
  y: number,
  z: number,
): number {
  if (pz >= z || s.z < z) return -1;
  const f = (z - pz) / (s.z - pz);
  const dx = lerp(px, s.x, f) - x;
  const dy = lerp(py, s.y, f) - y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Runs after all contacts, because a contact can push the ship across a plane or void the flyby. */
function passFlybys(s: CruiseState, px: number, py: number, pz: number): void {
  const { hazards } = s.leg;
  for (let i = 0; i < hazards.length; i++) {
    const hazard = hazards[i]!;
    if (hazard.kind !== 'rogue' || s.hazardFlag[i] !== HazardFlag.Fresh) continue;
    const rho = crossingDistance(s, px, py, pz, hazard.x, hazard.y, hazard.z);
    if (rho <= hazard.radius + SHIP_RADIUS_CU || rho > hazard.flybyRadius) continue;
    const closeness = 1 - (rho - hazard.radius) / (hazard.flybyRadius - hazard.radius);
    const { flybyEdgeShare } = TUNING;
    const dw = hazard.flybyDw * (flybyEdgeShare + (1 - flybyEdgeShare) * closeness);
    s.w = Math.min(s.balance.run.maxW, s.w + dw);
    s.hazardFlag[i] = HazardFlag.Spent;
    s.events.push({ type: 'flyby', hazard: i, dw });
  }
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
  const reach = s.stats.pickupRadius * s.balance.cruise.pickupRadiusScale + SHIP_RADIUS_CU;
  for (let i = 0; i < pickups.length; i++) {
    const pickup = pickups[i]!;
    const dz = s.z - pickup.z;
    if (dz > reach || dz < -reach || s.pickupTaken[i] === 1) continue;
    const dx = s.x - pickup.x;
    const dy = s.y - pickup.y;
    if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
    s.pickupTaken[i] = 1;
    const { id, kind, x, y, z } = pickup;
    const amount = gain(s, kind, pickup.amount);
    s.collected[kind] += amount;
    s.events.push({ type: 'pickup', kind, amount, id, x, y, z });
  }
}

function crossRings(s: CruiseState, px: number, py: number, pz: number): void {
  const { destinations, ringRadius } = s.leg;
  let ring = 0;
  for (let d = 0; d < destinations.length; d++) {
    const { rings } = destinations[d]!;
    for (let k = 0; k < rings.length; k += 3, ring++) {
      if (s.ringState[ring] !== RingState.Pending) continue;
      const miss = crossingDistance(s, px, py, pz, rings[k]!, rings[k + 1]!, rings[k + 2]!);
      if (miss < 0) continue;
      const passed = miss <= ringRadius;
      s.ringState[ring] = passed ? RingState.Passed : RingState.Missed;
      if (passed) gain(s, 'fuel', TUNING.ringFuel);
      s.events.push({ type: passed ? 'ringPass' : 'ringMiss', destination: d, index: k / 3 });
    }
  }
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
