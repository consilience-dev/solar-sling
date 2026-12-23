import { DT, ShipMode } from '@/contracts';
import { bodyState } from '@/sim/transit/bodies';
import { leadsTo, predict } from '../sim';
import type { ProtoState } from '../types';

const TUNING = {
  /** World seconds looked ahead, and ticks between two points. */
  seconds: 5,
  stride: 5,
};

const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** Where the ship goes from here, or would go if the line were let go now. The rules say what that leads to. */
export class Course {
  /** (x, y) pairs. */
  readonly points = new Float32Array(2 * Math.ceil(TUNING.seconds / DT / TUNING.stride));
  count = 0;
  /** The world whose ring comes next this way, the gate, or null when the way leads nowhere. */
  goal: number | 'gate' | null = null;

  get isGood(): boolean {
    return this.goal !== null;
  }

  update(s: ProtoState): void {
    const { spec } = s;
    this.goal = s.mode === ShipMode.Tethered ? s.hold.leadsTo : leadsTo(s, s.w, s.bearing);
    this.count = predict(s, TUNING.seconds, TUNING.stride, this.points);
    if (typeof this.goal !== 'number') return;
    // Past the ring it leads to, the straight line means nothing.
    const reach = spec.bodies[this.goal]!.anchor?.ringRadius ?? 0;
    for (let k = 0; k < this.count; k++) {
      bodyState(spec, this.goal, s.t + (k + 1) * TUNING.stride * DT, at);
      const d = Math.hypot(this.points[2 * k]! - at.x, this.points[2 * k + 1]! - at.y);
      if (d <= reach) this.count = k + 1;
    }
  }
}
