import type { BalanceConfig } from '@/contracts/balance';
import type { LegSpec } from '@/contracts/cruise';
import { hypot } from '@/core/dmath';
import { hazardRange } from './build';
import { coastingReach, isSolid } from './course';
import { distance, distanceToLine, linesOf } from './lines';

const TUNING = {
  /** Fuel on offer, in fuel at the nominal pad amounts, so tuning the amounts does not break legs. */
  fuel: { min: 60, max: 80, wisp: 2, bloom: 15 },
  blooms: [2, 3] as const,
  /** Blooms sit this far from the nearest line, cu. */
  bloomOffLine: [150, 350] as const,
  /** A bloom is guarded when a damaging hazard is at most this far away, surface to pickup, cu. */
  guardReach: 120,
  /** Pickups never sit deeper than this in a rock's shadow, cu from its surface. */
  pickupRoom: 15,
  maxRogues: 2,
  maxFlybyDw: 0.12,
  /** Flyby rings are centred this far from the nearest line, cu. */
  rogueOffLine: [80, 200] as const,
  nebulae: [3, 7] as const,
  nebulaOffAxis: 1.2,
  epsilon: 1e-6,
};

/**
 * Rules for generated legs that `validateLeg` does not know, because hand-made legs may break them.
 * Returns the problems, empty when the leg is fine.
 */
export function legChecks(leg: LegSpec, balance: BalanceConfig): string[] {
  return [
    ...checkPads(leg, balance),
    ...checkHazards(leg),
    ...checkApproach(leg),
    ...checkScenery(leg),
  ];
}

const within = (value: number, [lo, hi]: readonly [number, number]): boolean =>
  value >= lo - TUNING.epsilon && value <= hi + TUNING.epsilon;

function checkPads(leg: LegSpec, balance: BalanceConfig): string[] {
  const problems: string[] = [];
  const { padWispFuel, padBloomFuel } = balance.cruise;
  const { fuel, blooms: bloomRange, bloomOffLine } = TUNING;
  const lines = linesOf(leg.destinations);
  const pads = leg.pickups.filter((p) => p.kind === 'fuel');
  const blooms = pads.filter((p) => p.amount === padBloomFuel);
  const wisps = pads.filter((p) => p.amount === padWispFuel);
  if (blooms.length + wisps.length !== pads.length) problems.push('fuel that is no wisp or bloom');
  const total = wisps.length * fuel.wisp + blooms.length * fuel.bloom;
  if (!within(total, [fuel.min, fuel.max])) problems.push(`${total} fuel on offer`);
  if (!within(blooms.length, bloomRange)) problems.push(`${blooms.length} blooms`);

  for (const bloom of blooms) {
    const gap = Math.min(...lines.map((line) => distanceToLine(line, bloom, leg.length)));
    if (!within(gap, bloomOffLine)) {
      problems.push(`bloom ${bloom.id} is ${gap.toFixed(0)} cu off the lines`);
    }
  }
  const dangers = leg.hazards.filter((h) => h.kind !== 'darkCloud');
  const isGuarded = blooms.some((bloom) =>
    dangers.some((h) => distance(bloom, h) - h.radius <= TUNING.guardReach),
  );
  if (!isGuarded) problems.push('no guarded bloom');

  const reach = coastingReach(balance);
  const rocks = leg.hazards.filter(isSolid);
  for (const pickup of leg.pickups) {
    const coasting = lines.some(
      (line) => line.kind === 'level' && distanceToLine(line, pickup, leg.length) < reach,
    );
    if (coasting) problems.push(`pickup ${pickup.id} falls to a pilot who never steers`);
    if (rocks.some((h) => distance(pickup, h) - h.radius < TUNING.pickupRoom)) {
      problems.push(`pickup ${pickup.id} sits against a rock`);
    }
  }
  return problems;
}

function checkHazards(leg: LegSpec): string[] {
  const problems: string[] = [];
  const { hazards } = leg;
  if (!within(hazards.length, hazardRange(leg.backdrop.regionTo))) {
    problems.push(`${hazards.length} hazards`);
  }
  hazards.forEach((a, i) => {
    for (let j = i + 1; j < hazards.length; j++) {
      const b = hazards[j]!;
      if (distance(a, b) < a.radius + b.radius) problems.push(`hazards ${i} and ${j} overlap`);
    }
  });
  const lines = linesOf(leg.destinations);
  let rogues = 0;
  let flybyDw = 0;
  for (const h of hazards) {
    if (h.kind !== 'rogue') continue;
    rogues += 1;
    flybyDw += h.flybyDw;
    const gap = Math.min(...lines.map((line) => distanceToLine(line, h, leg.length)));
    if (!within(gap, TUNING.rogueOffLine)) problems.push(`flyby ${gap.toFixed(0)} cu off a line`);
    if (gap <= h.flybyRadius) problems.push('a line runs through a flyby ring');
  }
  if (rogues > TUNING.maxRogues) problems.push(`${rogues} rogue bodies`);
  if (flybyDw > TUNING.maxFlybyDw + TUNING.epsilon) problems.push(`flybys add ${flybyDw} rapidity`);
  return problems;
}

/** Nothing but pickups inside a ring, and nothing at all in the way of the arrival. */
function checkApproach(leg: LegSpec): string[] {
  const problems: string[] = [];
  for (const { nodeId, x, y, captureRadius, rings } of leg.destinations) {
    const end = { x, y, z: leg.length };
    for (const [i, hazard] of leg.hazards.entries()) {
      if (distance(hazard, end) < hazard.radius + captureRadius) {
        problems.push(`hazard ${i} overlaps the arrival at node ${nodeId}`);
      }
      for (let k = 0; k < rings.length; k += 3) {
        // Radius of the hazard where the ring's plane cuts it.
        const dz = hazard.z - rings[k + 2]!;
        const cut = hazard.radius * hazard.radius - dz * dz;
        const gap = hypot(hazard.x - rings[k]!, hazard.y - rings[k + 1]!);
        if (cut > 0 && gap < leg.ringRadius + Math.sqrt(cut)) {
          problems.push(`hazard ${i} is inside ring ${k / 3} of node ${nodeId}`);
        }
      }
    }
  }
  return problems;
}

function checkScenery(leg: LegSpec): string[] {
  const { nebulae } = leg.backdrop;
  const lines = linesOf(leg.destinations);
  const problems: string[] = [];
  if (!within(nebulae.length, TUNING.nebulae)) problems.push(`${nebulae.length} nebulae`);
  nebulae.forEach((nebula, i) => {
    const room = nebula.radius * TUNING.nebulaOffAxis;
    const crossed = lines.some((line) => distanceToLine(line, nebula, leg.length) < room);
    if (crossed || hypot(nebula.x, nebula.y) < room) problems.push(`nebula ${i} is on the course`);
  });
  return problems;
}
