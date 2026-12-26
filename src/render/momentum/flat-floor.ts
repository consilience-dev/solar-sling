import { Vector3 } from 'three';
import type { momentum } from '@/sim';
import type { Landmark } from './landmark';
import type { Floor } from './landmark-world';

const TUNING = {
  /** The hull begins to be down so far from a ship, and is it wholly from here on, cu. */
  from: 900,
  full: 300,
  /** The same over the face of a star, cu. */
  overStar: [2500, 900] as const,
  /** How wide a world looks that is down as much, rad: 6 degrees at first and 45 where it is whole. */
  looks: [(6 * Math.PI) / 180, (45 * Math.PI) / 180] as const,
  /** A ship is over a hull in seconds, not minutes as over a world, so the view comes round so many times faster. */
  haste: 2.5,
};

/** How far a ship is from the nearest point of a flat hull, cu, and which way is off it on the ship's side. */
export function nearHull(
  hulls: readonly momentum.FlightSurface[] | undefined,
  at: Readonly<momentum.FlightPickup>,
): { away: number; share: number; out: momentum.Dir } | null {
  let best: { away: number; share: number; out: momentum.Dir } | null = null;
  for (const hull of hulls ?? []) {
    if (hull.bend) continue;
    const { normal: n, along: a, length, width } = hull;
    const d = [at.x - hull.x, at.y - hull.y, at.z - hull.z] as const;
    const dot = (v: readonly number[]) => d[0] * v[0]! + d[1] * v[1]! + d[2] * v[2]!;
    const height = dot(n);
    const far = dot(a);
    const beside = Math.sqrt(Math.max(0, dot(d) - height * height - far * far));
    const past = [Math.max(0, Math.abs(far) - length / 2), Math.max(0, beside - width / 2)];
    const away = Math.hypot(height, past[0]!, past[1]!);
    if (away >= TUNING.from || (best && best.away <= away)) continue;
    const f = Math.min(1, (TUNING.from - away) / (TUNING.from - TUNING.full));
    const side = height < 0 ? -1 : 1;
    best = { away, share: f * f * (3 - 2 * f), out: [n[0] * side, n[1] * side, n[2] * side] };
  }
  return best;
}

/** A hull near by as the floor of the camera: straight below the ship on the side that it is on. */
export class FlatFloor {
  private readonly star: Floor | null = null;
  private readonly floor: Floor = {
    ...{ middle: new Vector3(), radius: 0, width: 0, haste: TUNING.haste },
  };

  constructor(
    private readonly hulls: readonly momentum.FlightSurface[] | undefined,
    star: Landmark | null = null,
  ) {
    if (!star || star.kind !== 'star') return;
    const { x, y, z, radius } = star;
    this.star = { middle: new Vector3(x, y, -z), radius, width: 0, haste: TUNING.haste };
  }

  /** `ship` in world axes. */
  under(ship: Vector3): Floor | null {
    const near = nearHull(this.hulls, { x: ship.x, y: ship.y, z: -ship.z });
    if (!near) return this.overStar(ship);
    const { away, share, out } = near;
    const { floor } = this;
    const [from, full] = TUNING.looks;
    floor.middle.set(out[0], out[1], -out[2]).multiplyScalar(-Math.max(1, away)).add(ship);
    floor.width = from + (full - from) * share;
    return floor;
  }

  /** Low over a star its face is down, as that of a planet is. */
  private overStar(ship: Vector3): Floor | null {
    const { star } = this;
    if (!star) return null;
    const [from, full] = TUNING.overStar;
    const high = ship.distanceTo(star.middle) - star.radius;
    if (high >= from) return null;
    const [least, most] = TUNING.looks;
    const f = Math.min(1, (from - high) / (from - full));
    star.width = least + (most - least) * f * f * (3 - 2 * f);
    return star;
  }
}
