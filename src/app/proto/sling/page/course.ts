import { DT, ShipMode } from '@/contracts';
import { wrapPi } from '@/core/dmath';
import { bodyState } from '@/sim/transit/bodies';
import { predict } from '../sim';
import type { ProtoState } from '../types';

const TUNING = {
  /** World seconds looked ahead, and ticks between two points. */
  seconds: 5,
  stride: 5,
};

const at = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

/** Where the ship goes from here, or would go if the line were let go now. */
export class Course {
  /** (x, y) pairs. */
  readonly points = new Float32Array(2 * Math.ceil(TUNING.seconds / DT / TUNING.stride));
  count = 0;
  /** It comes into the ring of a world that has not paid yet, or through the gate. */
  isGood = false;

  update(s: ProtoState): void {
    const { spec, system } = s;
    const held = s.mode === ShipMode.Tethered ? s.tBody : -1;
    const total = predict(s, TUNING.seconds, TUNING.stride, this.points);
    this.count = total;
    this.isGood = false;
    for (let k = 0; k < total; k++) {
      const x = this.points[2 * k]!;
      const y = this.points[2 * k + 1]!;
      const t = s.t + (k + 1) * TUNING.stride * DT;
      const caught = spec.bodies.some(({ id, anchor }) => {
        if (!anchor || id === held || s.used[id] === 1 || !system.bodies[id]?.value) return false;
        bodyState(spec, id, t, at);
        return Math.hypot(x - at.x, y - at.y) <= anchor.ringRadius;
      });
      if (!caught) continue;
      this.isGood = true;
      this.count = k + 1;
      return;
    }
    if (total === 0) return;
    // The path ends at the rim or at something solid. The rim is good where the gate is.
    const x = this.points[2 * total - 2]!;
    const y = this.points[2 * total - 1]!;
    const step = Math.hypot(x - s.x, y - s.y) / total;
    const atRim = Math.hypot(x, y) + step * 1.01 >= spec.radius;
    this.isGood =
      atRim && Math.abs(wrapPi(Math.atan2(x, y) - system.gate.bearing)) < system.gate.half;
  }
}
