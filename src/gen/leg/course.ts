import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, CruisePickup, LegLandmark } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { isDrifting, meetTime, meetWindow, positionAt } from './drift';
import { distance, distanceToSegment, segmentDistance } from './lines';

const TUNING = {
  /** Free space between a solid hazard and a pickup, so that a miss by a hair is still a grab. */
  pickupRoom: 18,
  /** How far beyond the outermost destinations a drifting rock may start, cu. */
  margin: 450,
  /** Pickups closer together than this look like one, cu. */
  pickupSpacing: 45,
  /** Free space between two solid hazards when the ship gets there, cu. */
  rockRoom: 12,
};

export type LandmarkKind = LegLandmark['kind'];

/** A clear lane through or past a landmark, from `a` to `b`. */
export interface Gap {
  a: Vec3;
  b: Vec3;
  radius: number;
}

export interface Landmark {
  kind: LandmarkKind;
  centre: Vec3;
  /** Half width across the course, cu. */
  radius: number;
  /** Half length along the course, cu. */
  depth: number;
  gap: Gap;
  /** Indices of the destinations whose direct routes lead through here. None for a detour. */
  routes: number[];
}

/** Whether a point lies in the ellipsoid that a place fills. */
export function isInside(
  { centre, radius, depth }: Omit<Landmark, 'kind' | 'gap' | 'routes'>,
  p: Vec3,
) {
  const x = (p.x - centre.x) / radius;
  const y = (p.y - centre.y) / radius;
  const z = (p.z - centre.z) / depth;
  return x * x + y * y + z * z <= 1;
}

export const isSolid = (hazard: CruiseHazard): boolean =>
  hazard.kind === 'rogue' || hazard.kind === 'debris';

/** Where a hazard is for as long as ships may meet it: from one point to another, the same for one at rest. */
export function sweepOf(hazard: CruiseHazard, parW: number, balance: BalanceConfig): [Vec3, Vec3] {
  if (!isDrifting(hazard)) return [hazard, hazard];
  const [from, to] = meetWindow(hazard, parW, balance);
  return [positionAt(hazard, from), positionAt(hazard, to)];
}

/** Free space between a hazard and the middle of a gap all along its sweep. */
export function clearanceTo(gap: Gap, hazard: CruiseHazard, [from, to]: [Vec3, Vec3]): number {
  const nearest =
    from === to ? distanceToSegment(gap.a, gap.b, from) : segmentDistance(gap.a, gap.b, from, to);
  return nearest - hazard.radius;
}

/** A leg under construction. Everything placed goes through here, so the gaps stay clear. */
export class Course {
  readonly landmarks: Landmark[] = [];
  readonly hazards: CruiseHazard[] = [];
  /** Where each hazard is when a par ship gets there. */
  private readonly meetings: Vec3[] = [];
  readonly pickups: CruisePickup[] = [];

  constructor(
    readonly balance: BalanceConfig,
    readonly parW: number,
  ) {}

  /**
   * Places a hazard that is at `hazard`'s position when a par ship arrives, drifting with `drift`.
   * Refuses when it would close a gap, hit another rock or sit on a pickup. Only a rock meant to fly
   * through a gap names it as `crossing`.
   */
  tryHazard(hazard: CruiseHazard, drift?: Vec3, crossing?: Gap): boolean {
    const { parW, balance } = this;
    const meeting = { x: hazard.x, y: hazard.y, z: hazard.z };
    const placed: CruiseHazard = { ...hazard };
    if (drift) {
      const t = meetTime(hazard.z, parW, balance);
      placed.x -= drift.x * t;
      placed.y -= drift.y * t;
      placed.z -= drift.z * t;
      Object.assign(placed, { vx: drift.x, vy: drift.y, vz: drift.z });
    }
    const reach = balance.cruise.lateralSpreadCu + TUNING.margin;
    if (placed.z <= 0 || Math.abs(placed.x) > reach || Math.abs(placed.y) > reach) return false;
    const solid = isSolid(hazard);
    const sweep = sweepOf(placed, parW, balance);
    for (const { gap } of this.landmarks) {
      if (gap !== crossing && clearanceTo(gap, placed, sweep) < gap.radius) return false;
    }
    if (solid) {
      for (const [i, other] of this.hazards.entries()) {
        const room = hazard.radius + other.radius + TUNING.rockRoom;
        if (isSolid(other) && distance(meeting, this.meetings[i]!) < room) return false;
      }
      const isOnPickup = this.pickups.some(
        (p) => distance(p, meeting) < hazard.radius + TUNING.pickupRoom,
      );
      if (isOnPickup) return false;
    }
    this.hazards.push(placed);
    this.meetings.push(meeting);
    return true;
  }

  /** Rocks that are inside a place when a par ship gets there. */
  rocksIn(place: Landmark): number {
    return this.hazards.filter((h, i) => h.kind === 'debris' && isInside(place, this.meetings[i]!))
      .length;
  }

  /** Takes back one hazard. */
  drop(index: number): void {
    this.hazards.splice(index, 1);
    this.meetings.splice(index, 1);
  }

  /** Takes back every hazard after the first `count`. */
  dropAfter(count: number): void {
    this.hazards.length = count;
    this.meetings.length = count;
  }

  dropLastPickup(): void {
    this.pickups.pop();
  }

  tryPickup(kind: CruisePickup['kind'], amount: number, { x, y, z }: Vec3): boolean {
    const p = { x, y, z };
    if (this.pickups.some((other) => distance(p, other) < TUNING.pickupSpacing)) return false;
    const isInRock = this.hazards.some(
      (h, i) => isSolid(h) && distance(p, this.meetings[i]!) < h.radius + TUNING.pickupRoom,
    );
    if (isInRock) return false;
    // Prizes cost a detour, so none may lie in a gap, its own or that of another place.
    const isPrize = !(kind === 'fuel' && amount === this.balance.cruise.padWispFuel);
    const isInGap = this.landmarks.some(
      ({ gap }) => distanceToSegment(gap.a, gap.b, p) < gap.radius,
    );
    if (isPrize && isInGap) return false;
    this.pickups.push({ id: this.pickups.length, kind, amount, x, y, z });
    return true;
  }
}
