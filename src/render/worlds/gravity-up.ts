import { Vector3 } from 'three';

/**
 * The flight lead's rule for up near a large world (prototype-A2-true-3d.md, 30.3): the galaxy's disc gives the up, and as
 * the world grows it turns toward "away from the world", so that the world becomes the floor.
 */
const TUNING = {
  /** How wide the world looks where the turn begins, and where it is whole, rad. */
  from: (6 * Math.PI) / 180,
  full: (45 * Math.PI) / 180,
  /** The view never rolls faster than this, rad/s, and eases into and out of it, 1/s. */
  most: Math.PI / 6,
  settle: 2,
  soft: 4,
  /** This close to the line of sight a direction gives no up, and the view holds the one it has: sine of 15 degrees. */
  least: 0.26,
};

const axis = new Vector3();
const level = new Vector3();
const out = new Vector3();

/** How far the world is the floor, 0 to 1, by how wide it looks. */
export function floorShare(width: number): number {
  const f = Math.min(1, Math.max(0, (width - TUNING.from) / (TUNING.full - TUNING.from)));
  return f * f * (3 - 2 * f);
}

/** The part of `v` across the sight, or false where there is too little of it. */
function across(v: Vector3, sight: Vector3, into: Vector3): boolean {
  into.copy(v).addScaledVector(sight, -v.dot(sight));
  const length = into.length();
  into.divideScalar(length || 1);
  return length >= TUNING.least;
}
const turnFrom = (a: Vector3, b: Vector3, sight: Vector3) =>
  Math.atan2(axis.crossVectors(a, b).dot(sight), a.dot(b));

export class GravityUp {
  /** The view's up, unit, square to the sight. */
  readonly up = new Vector3(0, 1, 0);
  private rate = 0;
  /** From the galaxy's up to "away", followed past half a turn, so that the side once chosen is kept. */
  private angle: number | null = null;

  reset(): void {
    this.rate = 0;
    this.angle = null;
  }

  /**
   * `sight` has already turned, and `up` with it. `away` points from the world's middle to the ship. `haste` is how many
   * times faster than usual it turns. Returns the angle that is left to turn, rad.
   */
  update(sight: Vector3, away: Vector3, width: number, dt: number, haste = 1): number {
    const { up } = this;
    const share = floorShare(width);
    if (share === 0) this.angle = null;
    level.set(0, up.y < 0 ? -1 : 1, 0);
    let left = 0;
    if (across(level, sight, level)) {
      let goal = 0;
      if (share > 0) {
        if (across(away, sight, out)) {
          const now = turnFrom(level, out, sight);
          const before = this.angle ?? now;
          this.angle = now + 2 * Math.PI * Math.round((before - now) / (2 * Math.PI));
        }
        goal = share * (this.angle ?? 0);
      }
      left = goal - turnFrom(level, up, sight);
      left -= 2 * Math.PI * Math.round(left / (2 * Math.PI));
    }
    const most = TUNING.most * haste;
    const wanted = Math.min(most, Math.max(-most, left * TUNING.settle * haste));
    this.rate += (wanted - this.rate) * (1 - Math.exp(-TUNING.soft * haste * dt));
    up.applyAxisAngle(sight, this.rate * dt);
    up.addScaledVector(sight, -up.dot(sight)).normalize();
    return Math.abs(left);
  }
}
