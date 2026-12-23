import { Matrix4, type Vector3 } from 'three';

/** A pass by a heavy body with the engine off: the true curve, a hyperbola, and the true speeds on it. */
export interface Flyby {
  /** Radius of the body and height of the lowest point over its ground, cu. */
  radius: number;
  height: number;
  /** Speed far away from it, cu/s. */
  speed: number;
  /** How far it bends the flight in all, rad. */
  bend: number;
  /** How far the plane of the flight leans from upright, rad. */
  lean: number;
}

export interface FlybyPoint {
  /** From the middle of the body, cu. */
  position: Vector3;
  velocity: Vector3;
}

const SOLVER = { steps: 40, close: 1e-10 };

/**
 * Where the ship is `t` seconds after the lowest point. It comes in along -z, level, and passes under the body.
 * Any `t` can be asked for, in any order.
 */
export function makeFlyby({ radius, height, speed, bend, lean }: Flyby) {
  const e = 1 / Math.sin(bend / 2);
  const a = (radius + height) / (e - 1);
  const rate = speed / a;
  const across = Math.sqrt(e * e - 1);
  // Lowest point along -y and flight along -z, then turned so that the way in is level.
  const turn = new Matrix4().makeRotationZ(lean).multiply(new Matrix4().makeRotationX(bend / 2));

  return {
    at(t: number, out: FlybyPoint): FlybyPoint {
      // Kepler's equation for a hyperbola, by Newton's method.
      const mean = rate * t;
      let f = Math.asinh(mean / e);
      for (let i = 0; i < SOLVER.steps; i++) {
        const step = (e * Math.sinh(f) - f - mean) / (e * Math.cosh(f) - 1);
        f -= step;
        if (Math.abs(step) < SOLVER.close) break;
      }
      const sh = Math.sinh(f);
      const ch = Math.cosh(f);
      const df = rate / (e * ch - 1);
      out.position.set(0, -a * (e - ch), -a * across * sh).applyMatrix4(turn);
      out.velocity.set(0, a * sh * df, -a * across * ch * df).applyMatrix4(turn);
      return out;
    },
  };
}
