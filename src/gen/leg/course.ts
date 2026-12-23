import type { BalanceConfig } from '@/contracts/balance';
import type { CruiseHazard, CruisePickup, LegDestination } from '@/contracts/cruise';
import type { Vec3 } from '@/contracts/math';
import { SHIP_RADIUS_CU } from '@/contracts/units';
import { type CourseLine, distance, distanceToLine, linesOf } from './lines';

const TUNING = {
  /** Free space between a hazard's surface and every line, cu. The spec asks for 40. */
  lineRoom: 44,
  /** Free space between the surfaces of two hazards, cu. */
  hazardRoom: 40,
  /** Free space between a solid hazard and a pickup, so that a miss by a hair is still a grab. */
  pickupRoom: 16,
  /** Pickups closer together than this look like one, cu. */
  pickupSpacing: 45,
  /** Added to the widest reach of a coasting ship around its level line, cu. */
  levelMargin: 0.5,
};

export const isSolid = (hazard: CruiseHazard): boolean =>
  hazard.kind === 'rogue' || hazard.kind === 'debris';

/** Distance from a level line within which a base ship in flow collects without steering. */
export function coastingReach(balance: BalanceConfig): number {
  const { pickupRadiusScale, flowPickupMul } = balance.cruise;
  return balance.ship.pickupRadius * pickupRadiusScale * flowPickupMul + SHIP_RADIUS_CU;
}

/** A leg under construction. Everything placed goes through here, so the lines stay clear. */
export class Course {
  readonly lines: CourseLine[];
  readonly trueLines: CourseLine[];
  readonly hazards: CruiseHazard[] = [];
  readonly pickups: CruisePickup[] = [];
  /** Fuel pads of the chains, in flying order. Goodies are hung next to them. */
  readonly chainPads: Vec3[] = [];
  readonly length: number;
  readonly levelRoom: number;

  constructor(
    readonly destinations: LegDestination[],
    readonly balance: BalanceConfig,
    /** Where pilots who never steer end up, when that is not above or below the destination. */
    strays: readonly CourseLine[] = [],
  ) {
    this.length = balance.cruise.legLengthCu;
    this.lines = [...linesOf(destinations), ...strays];
    this.trueLines = this.lines.filter((line) => line.kind === 'true');
    this.levelRoom = coastingReach(balance) + TUNING.levelMargin;
  }

  /** Distance to the nearest line, leaving out `except`. */
  lineGap(p: Vec3, except?: CourseLine): number {
    let gap = Infinity;
    for (const line of this.lines) {
      if (line !== except) gap = Math.min(gap, distanceToLine(line, p, this.length));
    }
    return gap;
  }

  private levelGap(p: Vec3): number {
    let gap = Infinity;
    for (const line of this.lines) {
      if (line.kind === 'level') gap = Math.min(gap, distanceToLine(line, p, this.length));
    }
    return gap;
  }

  /** Radius a hazard at `p` can have without crowding a line. */
  roomAt(p: Vec3, except?: CourseLine): number {
    return this.lineGap(p, except) - TUNING.lineRoom;
  }

  /** `except` is the line this hazard is meant to block. */
  canPlace(hazard: CruiseHazard, except?: CourseLine): boolean {
    if (this.roomAt(hazard, except) < hazard.radius) return false;
    for (const other of this.hazards) {
      if (distance(hazard, other) < hazard.radius + other.radius + TUNING.hazardRoom) return false;
    }
    if (!isSolid(hazard)) return true;
    return this.pickups.every((p) => distance(p, hazard) >= hazard.radius + TUNING.pickupRoom);
  }

  /** No pickup may fall to a pilot who never steers, or sit where grabbing it means a crash. */
  canPickup(p: Vec3): boolean {
    return (
      this.levelGap(p) >= this.levelRoom &&
      this.hazards.every((h) => !isSolid(h) || distance(p, h) >= h.radius + TUNING.pickupRoom) &&
      this.pickups.every((other) => distance(p, other) >= TUNING.pickupSpacing)
    );
  }

  addPickup(kind: CruisePickup['kind'], amount: number, { x, y, z }: Vec3): void {
    this.pickups.push({ id: this.pickups.length, kind, amount, x, y, z });
  }

  tryPickup(kind: CruisePickup['kind'], amount: number, p: Vec3): boolean {
    if (!this.canPickup(p)) return false;
    this.addPickup(kind, amount, p);
    return true;
  }

  /** All pads or none. They keep `room` to the pads of other chains. */
  tryChain(points: Vec3[], room = 0): boolean {
    const isFree = (p: Vec3): boolean => this.chainPads.every((q) => distance(p, q) >= room);
    if (!points.every((p) => isFree(p) && this.canPickup(p))) return false;
    for (const p of points) this.addPickup('fuel', this.balance.cruise.padWispFuel, p);
    this.chainPads.push(...points);
    return true;
  }
}
