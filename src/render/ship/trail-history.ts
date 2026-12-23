import { Vector3 } from 'three';

const TUNING = {
  /** Distance between stored samples, world units. */
  spacing: 0.3,
  /** Enough samples for the longest trail plus one partial step. */
  capacity: 64,
  /** Moving less than this share of the expected step counts as standing still (title screen, shots). */
  stillShare: 0.02,
};

/**
 * The path behind the ship, stored relative to the ship. It follows real movement, so the trail
 * curves around a slingshot, and keeps streaming backwards when the owner holds the ship in place.
 */
export class TrailHistory {
  /** xyz triples, newest first, relative to the ship. */
  private readonly samples = new Float32Array(TUNING.capacity * 3);
  private readonly step = new Vector3();

  static readonly maxLength = TUNING.spacing * (TUNING.capacity - 2);

  /** Lays a straight trail out behind the ship. */
  reset(heading: Vector3): void {
    for (let i = 0; i < TUNING.capacity; i++) this.write(i, heading, -i * TUNING.spacing);
  }

  /** `moved` is the ship's displacement since the last call, `cruise` the distance to stream when it stands still. */
  advance(moved: Vector3, heading: Vector3, cruise: number): void {
    const step = this.step.copy(moved);
    if (step.length() <= cruise * TUNING.stillShare) step.copy(heading).multiplyScalar(cruise);
    const s = this.samples;
    for (let i = 0; i < s.length; i += 3) {
      s[i]! -= step.x;
      s[i + 1]! -= step.y;
      s[i + 2]! -= step.z;
    }
    const gap = Math.hypot(s[0]!, s[1]!, s[2]!);
    const add = Math.min(Math.floor(gap / TUNING.spacing), TUNING.capacity);
    if (add === 0) return;
    const [x, y, z] = [s[0]! / gap, s[1]! / gap, s[2]! / gap];
    s.copyWithin(add * 3, 0, (TUNING.capacity - add) * 3);
    for (let i = 0; i < add; i++) {
      const d = gap - (add - i) * TUNING.spacing;
      s[i * 3] = x * d;
      s[i * 3 + 1] = y * d;
      s[i * 3 + 2] = z * d;
    }
  }

  /** Writes `count` points evenly spaced between `start` and `end` arc length behind the ship. */
  resample(out: Float32Array, count: number, start: number, end: number): void {
    const s = this.samples;
    const last = TUNING.capacity - 1;
    let k = 0;
    let [ax, ay, az] = [0, 0, 0];
    let from = 0;
    let len = Math.hypot(s[0]!, s[1]!, s[2]!);
    for (let i = 0; i < count; i++) {
      const want = start + ((end - start) * i) / (count - 1);
      while (from + len < want && k < last) {
        from += len;
        ax = s[k * 3]!;
        ay = s[k * 3 + 1]!;
        az = s[k * 3 + 2]!;
        k++;
        len = Math.hypot(s[k * 3]! - ax, s[k * 3 + 1]! - ay, s[k * 3 + 2]! - az);
      }
      const t = len > 0 ? Math.min((want - from) / len, 1) : 0;
      out[i * 3] = ax + (s[k * 3]! - ax) * t;
      out[i * 3 + 1] = ay + (s[k * 3 + 1]! - ay) * t;
      out[i * 3 + 2] = az + (s[k * 3 + 2]! - az) * t;
    }
  }

  private write(i: number, dir: Vector3, d: number): void {
    this.samples[i * 3] = dir.x * d;
    this.samples[i * 3 + 1] = dir.y * d;
    this.samples[i * 3 + 2] = dir.z * d;
  }
}
