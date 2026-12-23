import type { BalanceConfig } from '@/contracts/balance';
import type { LegDestination, LegSpec } from '@/contracts/cruise';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { hypot } from '@/core/dmath';
import { distanceToLane } from './lane';
import type { Leg } from './leg';

const TUNING = {
  /** Narrowest gap through a landmark, in dodge distances. */
  gapDodges: 2.5,
  /** Hull a rogue body may cost, 04-cruise-spec §5. */
  maxRogueDamage: 2,
  /** Room around the largest destination offset in which things may still be placed, cu. */
  volumeMargin: 500,
  /** Largest ring offset from the straight line, as a fraction of the ring radius. */
  maxRingSwing: 0.8,
  epsilon: 1e-6,
};

export type LegProblemCode = 'finite' | 'layout' | 'rings' | 'volume' | 'gap';
export interface LegProblem {
  code: LegProblemCode;
  message: string;
}

/**
 * Checks a leg against the layout rules of 04-cruise-spec §5. An empty list means the layout is fine. Whether
 * the leg can be flown unharmed is a separate question: let `createAutopilot` fly it.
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
  for (const destination of leg.destinations) checkRings(leg, destination, report);
  checkGaps(leg, balance, report);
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

function checkRings(leg: Leg, destination: LegDestination, report: Report): void {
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

/** Every landmark has a wide lane leading forward, free of anything that stands still in it. */
function checkGaps(leg: Leg, balance: BalanceConfig, report: Report): void {
  const { landmarks = [], hazards } = leg;
  const minWidth = TUNING.gapDodges * balance.cruise.dodgeDistance;
  landmarks.forEach(({ kind, gap }, i) => {
    const name = `gap of landmark ${i} (${kind})`;
    if (gap.radius * 2 < minWidth - TUNING.epsilon) report('gap', `${name} is too narrow`);
    if (!(gap.az > 0 && gap.bz > gap.az && gap.bz < leg.length)) {
      report('gap', `${name} does not lead forward along the leg`);
      return;
    }
    for (const hazard of hazards) {
      const isSolid = hazard.kind === 'debris' || hazard.kind === 'rogue';
      const { x, y, z, radius, vx = 0, vy = 0, vz = 0 } = hazard;
      // Drifting rocks may cross the lane. Dodging them is part of the leg.
      if (!isSolid || vx !== 0 || vy !== 0 || vz !== 0) continue;
      if (distanceToLane(gap, x, y, z) < gap.radius + radius - TUNING.epsilon) {
        report('gap', `${name} is blocked by ${hazard.kind} at z ${z.toFixed(0)}`);
      }
    }
  });
}
