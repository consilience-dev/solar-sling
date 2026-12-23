import type { BalanceConfig } from '@/contracts/balance';
import { hypot } from '@/core/dmath';
import { HAZARD_COUNT } from './build';
import type { CourseLeg } from './contract';
import { clearanceTo, isSolid } from './course';
import { isDrifting, meetTime, positionAt } from './drift';
import { distance, distanceToSegment } from './lines';

type Span = readonly [number, number];

const TUNING = {
  /** Fuel on offer, in fuel at the nominal pad amounts, so tuning the amounts does not break legs. */
  fuel: { range: [45, 125] as Span, wisp: 2, bloom: 15 },
  places: [3, 5] as Span,
  /** Narrowest gap, in dodge distances. */
  gapDodges: 2.5,
  /** Pickups are never closer to a rock than this when a par ship gets there, cu. */
  pickupRoom: 15,
  flybyDw: [0.05, 0.12] as Span,
  nebulae: [3, 7] as Span,
  epsilon: 1e-6,
};

const within = (value: number, [lo, hi]: Span): boolean =>
  value >= lo - TUNING.epsilon && value <= hi + TUNING.epsilon;

/**
 * Rules for generated legs that `validateLeg` does not know. `parW` is the par rapidity of the leg, which
 * tells when ships and drifting rocks meet. Returns the problems, empty when the leg is fine.
 */
export function legChecks(leg: CourseLeg, balance: BalanceConfig, parW: number): string[] {
  return [
    ...checkPlaces(leg, balance, parW),
    ...checkPickups(leg, balance, parW),
    ...checkHazards(leg),
    ...checkApproach(leg, balance, parW),
  ];
}

function checkPlaces(leg: CourseLeg, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
  const places = leg.landmarks ?? [];
  if (!within(places.length, TUNING.places)) problems.push(`${places.length} landmarks`);
  const narrowest = (TUNING.gapDodges * balance.cruise.dodgeDistance) / 2;
  const wisps = leg.pickups.filter((p) => p.amount === balance.cruise.padWispFuel);
  for (const [i, { gap }] of places.entries()) {
    const { ax, ay, az, bx, by, bz, radius } = gap;
    const lane = { a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, radius };
    if (radius < narrowest - TUNING.epsilon) problems.push(`gap ${i} is too narrow`);
    const marks = wisps.filter((p) => distanceToSegment(lane.a, lane.b, p) < 1);
    if (marks.length < 2) problems.push(`gap ${i} is not marked`);
    for (const [k, hazard] of leg.hazards.entries()) {
      if (clearanceTo(lane, hazard, parW, balance) < radius - TUNING.epsilon) {
        problems.push(`hazard ${k} closes gap ${i}`);
      }
    }
  }
  if (!within(leg.backdrop.nebulae.length, TUNING.nebulae)) {
    problems.push(`${leg.backdrop.nebulae.length} nebulae`);
  }
  return problems;
}

function checkPickups(leg: CourseLeg, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
  const { padWispFuel, padBloomFuel } = balance.cruise;
  const { range, wisp, bloom } = TUNING.fuel;
  let total = 0;
  for (const { kind, amount } of leg.pickups) {
    if (kind !== 'fuel') continue;
    if (amount === padWispFuel) total += wisp;
    else if (amount === padBloomFuel) total += bloom;
    else problems.push('fuel that is no wisp or bloom');
  }
  if (!within(total, range)) problems.push(`${total} fuel on offer`);
  const rocks = leg.hazards.filter(isSolid);
  for (const pickup of leg.pickups) {
    const t = meetTime(pickup.z, parW, balance);
    // Rocks were placed for their own meeting time, a moment before or after this one.
    const inRock = rocks.some(
      (h) => !isDrifting(h) && distance(positionAt(h, t), pickup) < h.radius + TUNING.pickupRoom,
    );
    if (inRock) problems.push(`pickup ${pickup.id} sits against a rock`);
  }
  return problems;
}

function checkHazards({ hazards }: CourseLeg): string[] {
  const problems: string[] = [];
  if (!within(hazards.length, HAZARD_COUNT)) problems.push(`${hazards.length} hazards`);
  for (const h of hazards) {
    if (h.kind === 'rogue' && !within(h.flybyDw, TUNING.flybyDw)) {
      problems.push(`flyby gain ${h.flybyDw}`);
    }
  }
  return problems;
}

/** Nothing but pickups inside a ring while ships pass, and nothing at all in the way of the arrival. */
function checkApproach(leg: CourseLeg, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
  for (const { nodeId, x, y, captureRadius, rings } of leg.destinations) {
    const end = { x, y, z: leg.length };
    for (const [i, hazard] of leg.hazards.entries()) {
      const arrival = positionAt(hazard, meetTime(leg.length, parW, balance));
      if (distance(arrival, end) < hazard.radius + captureRadius) {
        problems.push(`hazard ${i} overlaps the arrival at node ${nodeId}`);
      }
      for (let k = 0; k < rings.length; k += 3) {
        const h = positionAt(hazard, meetTime(rings[k + 2]!, parW, balance));
        // Radius of the hazard where the ring's plane cuts it.
        const dz = h.z - rings[k + 2]!;
        const cut = hazard.radius * hazard.radius - dz * dz;
        const gap = hypot(h.x - rings[k]!, h.y - rings[k + 1]!);
        if (cut > 0 && gap < leg.ringRadius + Math.sqrt(cut)) {
          problems.push(`hazard ${i} is inside ring ${k / 3} of node ${nodeId}`);
        }
      }
    }
  }
  return problems;
}
