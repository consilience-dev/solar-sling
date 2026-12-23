import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, LegDestination, LegSpec } from '@/contracts/cruise';
import { C_CU, SHIP_RADIUS_CU } from '@/contracts/units';
import { cos, cosh, hypot, sin, TAU, tanh } from '@/core/dmath';

const TUNING = {
  /** Up to this tier the true line must be completely clear; above it, one dodge is allowed. */
  calmTier: 0.5,
  /** Free space between the straight line and any damaging hazard on calm legs, cu. */
  clearance: 40,
  maxDodge: 60,
  /** Obstacles spread over more than this along z take more than one dodge, cu. */
  dodgeSpan: 600,
  dodgeOffsets: [15, 30, 45, 60],
  dodgeDirections: 16,
  /** Hull a rogue body may cost, 04-cruise-spec §5. */
  maxRogueDamage: 2,
  /** Room around the largest destination offset in which things may still be placed, cu. */
  volumeMargin: 500,
  /** Largest ring offset from the straight line, as a fraction of the ring radius. */
  maxRingSwing: 0.8,
  /** Step for adding up dust heat along the straight line, cu. */
  heatStride: 5,
  epsilon: 1e-6,
};

export type LegProblemCode = 'finite' | 'layout' | 'rings' | 'volume' | 'cleanLine';
export interface LegProblem {
  code: LegProblemCode;
  message: string;
}

/**
 * Checks a leg against the layout rules of 04-cruise-spec §5. An empty list means the leg is fine.
 * `tier` is the difficulty of the node the leg leads to, which LegSpec does not carry.
 */
export function validateLeg(leg: LegSpec, balance: BalanceConfig, tier = 0): LegProblem[] {
  const problems: LegProblem[] = [];
  const report = (code: LegProblemCode, message: string) => problems.push({ code, message });

  checkFinite(leg, 'leg', report);
  // Geometry on NaN or infinite numbers would only add noise.
  if (problems.length > 0) return problems;

  checkLayout(leg, balance, tier, report);
  checkVolume(leg, balance, report);
  if (!(leg.length > 0)) return problems;
  for (const destination of leg.destinations) {
    checkRings(leg, destination, report);
    // Every leg starts level, so this is the path of a pilot who never steers. It allows no dodge at any tier.
    checkCleanLine(leg, { ...destination, y: 0 }, 'level line', balance, false, report);
    const mayDodge = tier > TUNING.calmTier;
    if (destination.y !== 0) {
      checkCleanLine(leg, destination, 'true line', balance, mayDodge, report);
    }
  }
  return problems;
}

type Report = (code: LegProblemCode, message: string) => void;

function checkFinite(value: unknown, path: string, report: Report): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) report('finite', `${path} is ${value}`);
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) checkFinite(child, `${path}.${key}`, report);
  }
}

function checkLayout(leg: LegSpec, balance: BalanceConfig, tier: number, report: Report): void {
  for (const key of ['legLy', 'length', 'tauStarYears', 'ringRadius'] as const) {
    if (!(leg[key] > 0)) report('layout', `${key} must be positive`);
  }
  if (leg.destinations.length === 0) report('layout', 'no destinations');
  const nodeIds = leg.destinations.map((d) => d.nodeId);
  if (new Set(nodeIds).size !== nodeIds.length) report('layout', 'duplicate destination nodes');
  const { destYBase, destYTier, rogueMaxRadius } = balance.cruise;
  const maxHeight = destYBase + destYTier * tier;
  for (const { nodeId, x, y, captureRadius } of leg.destinations) {
    // The far plane is implied by the type, so only the position on it can be wrong.
    if (Math.abs(x) > balance.cruise.lateralSpreadCu + TUNING.epsilon) {
      report('layout', `destination ${nodeId} is too far sideways`);
    }
    if (Math.abs(y) > maxHeight + TUNING.epsilon)
      report('layout', `destination ${nodeId} is too high or low`);
    if (!(captureRadius > 0)) report('layout', `destination ${nodeId} has no capture radius`);
  }
  leg.pickups.forEach(({ id, amount }, i) => {
    if (id !== i) report('layout', `pickup ${i} has id ${id}`);
    if (!(amount > 0)) report('layout', `pickup ${i} is empty`);
  });
  leg.hazards.forEach((hazard, i) => {
    if (!(hazard.radius > 0)) report('layout', `hazard ${i} has no radius`);
    if (hazard.kind !== 'rogue') return;
    if (hazard.radius > rogueMaxRadius) report('layout', `hazard ${i} is too large`);
    if (hazard.damage > TUNING.maxRogueDamage) report('layout', `hazard ${i} costs too much hull`);
    if (hazard.flybyRadius <= hazard.radius + SHIP_RADIUS_CU) {
      report('layout', `hazard ${i} has no room for its flyby`);
    }
  });
}

function checkVolume(leg: LegSpec, balance: BalanceConfig, report: Report): void {
  const side = balance.cruise.lateralSpreadCu + TUNING.volumeMargin;
  const isInside = (p: { x: number; y: number; z: number }) =>
    p.z > 0 && p.z < leg.length && Math.abs(p.x) <= side && Math.abs(p.y) <= side;
  leg.hazards.forEach((hazard, i) => {
    if (!isInside(hazard)) report('volume', `hazard ${i} is outside the leg`);
  });
  leg.pickups.forEach((pickup, i) => {
    if (!isInside(pickup)) report('volume', `pickup ${i} is outside the leg`);
  });
}

function checkRings(leg: LegSpec, destination: LegDestination, report: Report): void {
  const { rings, nodeId } = destination;
  if (rings.length % 3 !== 0) {
    report('rings', `destination ${nodeId}: ring array is not x, y, z triples`);
    return;
  }
  let previous = 0;
  for (let k = 0; k < rings.length; k += 3) {
    const z = rings[k + 2]!;
    const name = `destination ${nodeId}: ring ${k / 3}`;
    if (z <= previous || z >= leg.length) report('rings', `${name} is out of order or off the leg`);
    previous = z;
    const f = z / leg.length;
    const swing = hypot(rings[k]! - destination.x * f, rings[k + 1]! - destination.y * f);
    if (swing > leg.ringRadius * TUNING.maxRingSwing + TUNING.epsilon) {
      report('rings', `${name} is too far from the straight line`);
    }
  }
}

/** Distance from a hazard's surface to the origin-destination line displaced by (ox, oy). */
function gapToLine(
  leg: LegSpec,
  destination: LegDestination,
  hazard: CruiseHazard,
  ox = 0,
  oy = 0,
): number {
  const { x, y } = destination;
  const z = leg.length;
  const hx = hazard.x - ox;
  const hy = hazard.y - oy;
  const f = (hx * x + hy * y + hazard.z * z) / (x * x + y * y + z * z);
  const dz = hazard.z - f * z;
  const lateral = hypot(hx - f * x, hy - f * y);
  return hypot(lateral, dz) - hazard.radius;
}

/** Reports damaging hazards on the line from the origin to `destination`, unless one dodge gets past them. */
function checkCleanLine(
  leg: LegSpec,
  destination: LegDestination,
  course: string,
  balance: BalanceConfig,
  mayDodge: boolean,
  report: Report,
): void {
  const name = `destination ${destination.nodeId}: ${course}`;
  const solid = leg.hazards.filter((h) => h.kind === 'rogue' || h.kind === 'debris');
  const required = mayDodge ? SHIP_RADIUS_CU : TUNING.clearance;
  const blockers = solid.filter((h) => gapToLine(leg, destination, h) < required);
  if (blockers.length > 0 && (!mayDodge || !canDodge(leg, destination, solid, blockers))) {
    const list = blockers.map((h) => `${h.kind} at z ${h.z.toFixed(0)}`).join(', ');
    report('cleanLine', `${name} blocked by ${list}`);
  }
  if (overheats(leg, destination, balance, mayDodge ? 0 : TUNING.clearance)) {
    report('cleanLine', `${name} has dust that costs hull`);
  }
}

/** Whether one sideways shift of the line gets past all blockers without meeting something else. */
function canDodge(
  leg: LegSpec,
  destination: LegDestination,
  solid: CruiseHazard[],
  blockers: CruiseHazard[],
): boolean {
  const from = Math.min(...blockers.map((h) => h.z - h.radius));
  const to = Math.max(...blockers.map((h) => h.z + h.radius));
  if (to - from > TUNING.dodgeSpan) return false;
  const nearby = solid.filter((h) => h.z + h.radius >= from && h.z - h.radius <= to);
  for (const offset of TUNING.dodgeOffsets) {
    for (let i = 0; i < TUNING.dodgeDirections; i++) {
      const angle = (TAU * i) / TUNING.dodgeDirections;
      const ox = offset * cos(angle);
      const oy = offset * sin(angle);
      if (nearby.every((h) => gapToLine(leg, destination, h, ox, oy) > SHIP_RADIUS_CU)) return true;
    }
  }
  return false;
}

/**
 * Adds up dust heat along the straight line with the clouds grown by `margin`. Heat per distance,
 * sqrt(cosh w) / speed(w), has no maximum between the rapidity limits, so checking both limits is enough.
 */
function overheats(
  leg: LegSpec,
  destination: LegDestination,
  balance: BalanceConfig,
  margin: number,
): boolean {
  const dust = leg.hazards.filter((h) => h.kind === 'dust');
  if (dust.length === 0) return false;
  const { speedFloor, heatCoolPerSecond } = balance.cruise;
  const slope = hypot(hypot(destination.x, destination.y), leg.length) / leg.length;
  return [balance.run.minW, balance.run.maxW].some((w) => {
    const speed = C_CU * (speedFloor + (1 - speedFloor) * tanh(w));
    const seconds = (TUNING.heatStride * slope) / speed;
    const intensity = Math.sqrt(cosh(w)) * balance.ship.dustMul;
    let heat = 0;
    for (let z = 0; z <= leg.length; z += TUNING.heatStride) {
      const x = (destination.x * z) / leg.length;
      const y = (destination.y * z) / leg.length;
      let rate = 0;
      for (const cloud of dust) {
        const lateral = hypot(cloud.x - x, cloud.y - y);
        if (hypot(lateral, cloud.z - z) < cloud.radius + margin) rate += cloud.heatRate;
      }
      heat = rate > 0 ? heat + rate * intensity * seconds : heat - heatCoolPerSecond * seconds;
      if (heat >= 1) return true;
      heat = Math.max(0, heat);
    }
    return false;
  });
}
