import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, CruisePickup } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { type DriftingHazard, isDrifting, meetTime, meetWindow, positionAt } from './drift';
import { distance, distanceToSegment } from './lines';

const TUNING = {
  /** Free space between a solid hazard and a pickup, so that a miss by a hair is still a grab. */
  pickupRoom: 18,
  /** Pickups closer together than this look like one, cu. */
  pickupSpacing: 45,
  /** Free space between two solid hazards when the ship gets there, cu. */
  rockRoom: 12,
  /** Positions checked along the way a drifting hazard covers while ships pass. */
  sweepSteps: 6,
};

export type LandmarkKind = 'nebula' | 'asteroids' | 'rogue' | 'wreck' | 'pulsar';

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
  /** Index of the destination whose direct route leads here, or -1 for a detour. */
  route: number;
}

export const isSolid = (hazard: CruiseHazard): boolean =>
  hazard.kind === 'rogue' || hazard.kind === 'debris';

/** Free space between a hazard and the middle of a gap for as long as ships may be there. */
export function clearanceTo(
  gap: Gap,
  hazard: CruiseHazard,
  parW: number,
  balance: BalanceConfig,
): number {
  const meeting = positionAt(hazard, meetTime(hazard.z, parW, balance));
  const steps = isDrifting(hazard) ? TUNING.sweepSteps : 0;
  const [from, to] = meetWindow(meeting.z, parW, balance);
  let clearance = Infinity;
  for (let i = 0; i <= steps; i++) {
    const p = steps === 0 ? hazard : positionAt(hazard, from + ((to - from) * i) / steps);
    clearance = Math.min(clearance, distanceToSegment(gap.a, gap.b, p) - hazard.radius);
  }
  return clearance;
}

/** A leg under construction. Everything placed goes through here, so the gaps stay clear. */
export class Course {
  readonly landmarks: Landmark[] = [];
  readonly hazards: DriftingHazard[] = [];
  /** Where each hazard is when a par ship gets there. */
  private readonly meetings: Vec3[] = [];
  readonly pickups: CruisePickup[] = [];

  constructor(
    readonly balance: BalanceConfig,
    readonly parW: number,
  ) {}

  /**
   * Places a hazard that is at `hazard`'s position when a par ship arrives, drifting with `drift`.
   * Refuses when it would close a gap, hit another rock or sit on a pickup.
   */
  tryHazard(hazard: CruiseHazard, drift?: Vec3): boolean {
    const { parW, balance } = this;
    const meeting = { x: hazard.x, y: hazard.y, z: hazard.z };
    const placed: DriftingHazard = { ...hazard };
    if (drift) {
      const t = meetTime(hazard.z, parW, balance);
      placed.x -= drift.x * t;
      placed.y -= drift.y * t;
      placed.z -= drift.z * t;
      Object.assign(placed, { vx: drift.x, vy: drift.y, vz: drift.z });
    }
    const solid = isSolid(hazard);
    for (const { gap } of this.landmarks) {
      if (clearanceTo(gap, placed, parW, balance) < gap.radius) return false;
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

  /** Takes back every hazard after the first `count`. */
  dropAfter(count: number): void {
    this.hazards.length = count;
    this.meetings.length = count;
  }

  tryPickup(kind: CruisePickup['kind'], amount: number, { x, y, z }: Vec3): boolean {
    const p = { x, y, z };
    if (this.pickups.some((other) => distance(p, other) < TUNING.pickupSpacing)) return false;
    const isInRock = this.hazards.some(
      (h, i) => isSolid(h) && distance(p, this.meetings[i]!) < h.radius + TUNING.pickupRoom,
    );
    if (isInRock) return false;
    this.pickups.push({ id: this.pickups.length, kind, amount, x, y, z });
    return true;
  }
}
