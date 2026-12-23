import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, LegSpec } from '@/contracts/cruise';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { hypot } from '@/core/dmath';
import { CROSSING, STAGES } from './build';
import { clearanceTo, type Gap, isSolid, sweepOf } from './course';
import { isDrifting, laneTime, meetTime, pacedSpeedAt, positionAt, speedAt } from './drift';
import { distance, distanceToSegment, mix } from './lines';
import { longestQuiet, MAX_QUIET } from './rhythm';

type Span = readonly [number, number];

const TUNING = {
  /** Fuel on offer, in fuel at the nominal pad amounts, so tuning the amounts does not break legs. */
  fuel: { range: [35, 115] as Span, wisp: 2, bloom: 15 },
  places: [2, 7] as Span,
  /** Hazards per 1,000 cu. */
  density: [4.5, 17] as Span,
  /** Length of the direct routes at par speed, s on the player's clock. */
  seconds: [22, 28] as Span,
  flybys: 2,
  /** Greatest distance from a direct route to a flyby ring that counts for it, cu. */
  flybyReach: 120,
  /** Drifting rocks this near to the exotic matter guard it, cu. At least so many. */
  guard: { reach: 140, least: 2 },
  /** Narrowest gap, in dodge distances. */
  gapDodges: 2.5,
  /** Rocks that cross each gap: how many at least, longest time that one is in the way, s on the player's clock, and their largest reach as a share of a dodge. */
  crossers: { least: 2, shut: 1.5, dodgeShare: 0.6 },
  /** Pickups are never closer to a rock than this when a par ship gets there, cu. */
  pickupRoom: 15,
  flybyDw: [0.05, 0.12] as Span,
  nebulae: [3, 7] as Span,
  epsilon: 1e-6,
};

const within = (value: number, [lo, hi]: Span): boolean =>
  value >= lo - TUNING.epsilon && value <= hi + TUNING.epsilon;

/**
 * What every generated leg promises, beyond the rules of `validateLeg`: gaps that stay open and marked,
 * pickups off the rocks, free rings and arrivals. `parW` is the par rapidity of the leg, which tells when
 * ships and drifting rocks meet. Returns the problems, empty when the leg is fine.
 */
export function fairChecks(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  return [
    ...checkGaps(leg, balance, parW),
    ...checkPickups(leg, balance, parW),
    ...checkApproach(leg, balance, parW),
  ];
}

/** Whether there is enough to do, to win and to fear. */
export function richChecks(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  return [
    ...checkRoutes(leg, balance, parW),
    ...checkOffer(leg, balance),
    ...checkHazards(leg),
    ...checkExotic(leg, balance, parW),
  ];
}

export const legChecks = (leg: LegSpec, balance: BalanceConfig, parW: number): string[] => [
  ...fairChecks(leg, balance, parW),
  ...richChecks(leg, balance, parW),
];

/** Every direct route is as long as it should be, crosses two places and is never dull. */
function checkRoutes(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
  const { landmarks = [], length } = leg;
  if (!within(landmarks.length, TUNING.places)) problems.push(`${landmarks.length} landmarks`);
  for (const d of leg.destinations) {
    const { nodeId, x, y } = d;
    const seconds = Math.sqrt(x * x + y * y + length * length) / pacedSpeedAt(parW, balance);
    if (!within(seconds, TUNING.seconds)) {
      problems.push(`the flight to node ${nodeId} takes ${seconds.toFixed(1)} s`);
    }
    const crossed = landmarks.filter((l) => {
      const f = l.z / length;
      return hypot(l.x - x * f, l.y - y * f) < l.radius * CROSSING;
    });
    if (crossed.length < STAGES.length) {
      problems.push(`the route to node ${nodeId} crosses ${crossed.length} places`);
    }
    const quiet = longestQuiet(d, leg, parW, length, balance);
    if (quiet.seconds > MAX_QUIET) {
      const where = `z ${quiet.from.toFixed(0)} to ${quiet.to.toFixed(0)}`;
      problems.push(`the route to node ${nodeId} is quiet from ${where}`);
    }
  }
  return problems;
}

/** One piece of exotic matter, outside the gaps and behind drifting rocks. */
function checkExotic(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  const found = leg.pickups.filter((p) => p.kind === 'exotic');
  const [prize] = found;
  if (found.length !== 1 || !prize) return [`${found.length} exotic pickups`];
  const isSafe = (leg.landmarks ?? []).some(({ gap }) => {
    const a = { x: gap.ax, y: gap.ay, z: gap.az };
    return distanceToSegment(a, { x: gap.bx, y: gap.by, z: gap.bz }, prize) < gap.radius;
  });
  const t = meetTime(prize.z, parW, balance);
  const guards = leg.hazards.filter(
    (h) => isDrifting(h) && distance(positionAt(h, t), prize) - h.radius < TUNING.guard.reach,
  );
  if (isSafe) return ['the exotic matter lies in a gap'];
  const isInField = (leg.landmarks ?? []).some(
    (l) =>
      hypot(prize.x - l.x, prize.y - l.y) < l.radius && prize.z > l.gap.az && prize.z < l.gap.bz,
  );
  if (!isInField) return ['the exotic matter lies outside every place'];
  return guards.length < TUNING.guard.least ? ['the exotic matter is not guarded'] : [];
}

function checkGaps(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
  const places = leg.landmarks ?? [];
  const narrowest = (TUNING.gapDodges * balance.cruise.dodgeDistance) / 2;
  const sweeps = leg.hazards.map((h) => sweepOf(h, parW, balance));
  const wisps = leg.pickups.filter((p) => p.amount === balance.cruise.padWispFuel);
  for (const [i, { gap }] of places.entries()) {
    const { ax, ay, az, bx, by, bz, radius } = gap;
    const lane = { a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, radius };
    if (radius < narrowest - TUNING.epsilon) problems.push(`gap ${i} is too narrow`);
    const marks = wisps.filter((p) => distanceToSegment(lane.a, lane.b, p) < 1);
    if (marks.length < 2) problems.push(`gap ${i} is not marked`);
    let crossers = 0;
    for (const [k, hazard] of leg.hazards.entries()) {
      if (clearanceTo(lane, hazard, sweeps[k]!) >= radius - TUNING.epsilon) continue;
      if (!isFairCrosser(hazard, parW, balance)) problems.push(`hazard ${k} closes gap ${i}`);
      else if (meetsPar(hazard, lane, parW, balance)) crossers += 1;
    }
    if (crossers < TUNING.crossers.least) problems.push(`${crossers} rocks cross gap ${i}`);
  }
  return problems;
}

/** A rock may drift through a gap if one dodge clears it and it is soon gone. */
function isFairCrosser(h: CruiseHazard, parW: number, balance: BalanceConfig): boolean {
  if (h.kind !== 'debris' || !isDrifting(h)) return false;
  const across = hypot(h.vx ?? 0, h.vy ?? 0);
  const pace = pacedSpeedAt(parW, balance) / speedAt(parW, balance);
  const { shut, dodgeShare } = TUNING.crossers;
  const reach = h.radius + SHIP_RADIUS_CU;
  return (2 * reach) / across / pace <= shut && reach <= balance.cruise.dodgeDistance * dodgeShare;
}

/** Whether a rock is in a gap just when a par ship flying down its middle gets there. */
function meetsPar(h: CruiseHazard, lane: Gap, parW: number, balance: BalanceConfig): boolean {
  const middle = mix(lane.a, lane.b, (h.z - lane.a.z) / (lane.b.z - lane.a.z));
  const p = positionAt(h, laneTime(lane, middle, parW, balance));
  return distance(p, middle) < lane.radius;
}

function checkOffer(leg: LegSpec, balance: BalanceConfig): string[] {
  const problems: string[] = [];
  if (!within(leg.backdrop.nebulae.length, TUNING.nebulae)) {
    problems.push(`${leg.backdrop.nebulae.length} nebulae`);
  }
  const { padWispFuel, padBloomFuel } = balance.cruise;
  const { range, wisp, bloom } = TUNING.fuel;
  const pods = leg.pickups.filter((p) => p.kind === 'snacks');
  if (pods.length > 1 || pods.some((p) => p.amount !== 1)) problems.push('more than one snack pod');
  let total = 0;
  for (const { kind, amount } of leg.pickups) {
    if (kind !== 'fuel') continue;
    if (amount === padWispFuel) total += wisp;
    else if (amount === padBloomFuel) total += bloom;
    else problems.push('fuel that is no wisp or bloom');
  }
  if (!within(total, range)) problems.push(`${total} fuel on offer`);
  return problems;
}

function checkPickups(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
  const problems: string[] = [];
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

/** Whether a direct route runs close enough to a body to swing by. */
function isBesideRoute(h: Extract<CruiseHazard, { kind: 'rogue' }>, leg: LegSpec): boolean {
  const f = h.z / leg.length;
  return leg.destinations.some(
    (d) => hypot(h.x - d.x * f, h.y - d.y * f) - h.flybyRadius < TUNING.flybyReach,
  );
}

function checkHazards(leg: LegSpec): string[] {
  const { hazards, length } = leg;
  const problems: string[] = [];
  if (!within((hazards.length * 1000) / length, TUNING.density)) {
    problems.push(`${hazards.length} hazards`);
  }
  const flybys = hazards.filter((h) => h.kind === 'rogue' && isBesideRoute(h, leg)).length;
  if (flybys < TUNING.flybys) problems.push(`${flybys} flybys`);
  for (const h of hazards) {
    if (h.kind === 'rogue' && !within(h.flybyDw, TUNING.flybyDw)) {
      problems.push(`flyby gain ${h.flybyDw}`);
    }
  }
  return problems;
}

/** Nothing but pickups inside a ring while ships pass, and nothing at all in the way of the arrival. */
function checkApproach(leg: LegSpec, balance: BalanceConfig, parW: number): string[] {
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
