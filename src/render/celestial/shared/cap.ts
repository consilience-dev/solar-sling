import { type BufferGeometry, Matrix3, type PerspectiveCamera, Vector3 } from 'three';
import { makeCap } from '../../worlds';

const TUNING = { margin: 2 };

/** One set of rays for all bodies of a page, given back when the last of them goes. */
let cap: BufferGeometry | null = null;
let users = 0;

export function borrowCap(): BufferGeometry {
  cap ??= makeCap();
  users++;
  return cap;
}

export function returnCap(): void {
  if (--users > 0) return;
  cap?.dispose();
  cap = null;
}

/** How a camera sees a ball, as `cap.vert.glsl` wants it. */
export class CapView {
  readonly uniforms = {
    uToMiddle: { value: new Vector3() },
    uFrame: { value: new Matrix3() },
    uRadius: { value: 1 },
    /** Angle of a pixel, rad. */
    uPixel: { value: 0.001 },
  };
  private readonly to = new Vector3();
  private readonly side = new Vector3();
  private readonly up = new Vector3();
  private readonly eye = new Vector3();
  /** From the eye to the middle, in radii. */
  away = 1;

  look(camera: PerspectiveCamera, middle: Vector3, radius: number, lines: number): void {
    const { uniforms: u, to, side, up, eye } = this;
    to.copy(middle).sub(eye.setFromMatrixPosition(camera.matrixWorld));
    this.away = to.length() / radius;
    u.uRadius.value = radius;
    u.uToMiddle.value.copy(to).divideScalar(radius);
    to.normalize();
    side.set(0, 1, 0).cross(to);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0).cross(to);
    side.normalize();
    up.crossVectors(to, side);
    u.uFrame.value.set(side.x, up.x, to.x, side.y, up.y, to.y, side.z, up.z, to.z);
    u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (lines || 1080);
  }

  /** Half the angle that covers everything up to `reach` radii from the middle. */
  across(reach: number): number {
    const { away } = this;
    if (away <= reach * 1.02) return Math.PI;
    return Math.min(
      Math.PI,
      Math.asin(reach / away) * 1.02 + TUNING.margin * this.uniforms.uPixel.value,
    );
  }
}
