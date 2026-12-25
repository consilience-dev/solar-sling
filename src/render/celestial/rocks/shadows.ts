import {
  DepthTexture,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  RedFormat,
  UnsignedIntType,
  Vector3,
  WebGLRenderTarget,
} from 'three';

/** Square boxes round the eye, along the sunlight, three at most. Each is wider and coarser than the one inside it. */

const TUNING = {
  /** How far ahead of the eye the middle is, in halves. */
  ahead: 0.62,
} as const;

export interface ShadeSpec {
  /** Texels along a side. */
  size: number;
  /** Half the side of each, m. */
  half: readonly number[];
  /** Each is drawn anew after so many frames: far shadows go so slowly that a few frames late cannot be seen. */
  every: readonly number[];
}

export interface ShadeBox {
  /** Whether it is to be drawn anew. Whoever draws it says so with `drawn`. */
  isDue: boolean;
  half: number;
  /** World size of a texel, m. */
  texel: number;
  middle: Vector3;
  view: Matrix4;
  target: WebGLRenderTarget;
}

export class ShadeBoxes {
  readonly boxes: readonly ShadeBox[];
  readonly right = new Vector3();
  readonly over = new Vector3();
  private readonly at = new Vector3();
  private frame = 0;

  readonly toSun = new Vector3();

  constructor(
    private readonly spec: ShadeSpec,
    toSun: Vector3,
  ) {
    this.turn(toSun);
    const { size } = spec;
    this.boxes = spec.half.map((half) => {
      const depth = new DepthTexture(size, size, UnsignedIntType);
      depth.compareFunction = LessEqualCompare;
      depth.minFilter = depth.magFilter = LinearFilter;
      return {
        isDue: true,
        ...{ half, texel: (2 * half) / size, middle: new Vector3(), view: new Matrix4() },
        target: new WebGLRenderTarget(size, size, { format: RedFormat, depthTexture: depth }),
      };
    });
  }

  /** Turns the sunlight. `toSun` is the way to it, of any length. */
  turn(toSun: Vector3): void {
    this.toSun.copy(toSun).normalize();
    this.right.set(0, 1, 0).cross(this.toSun);
    if (this.right.lengthSq() < 1e-3) this.right.set(1, 0, 0);
    this.right.normalize();
    this.over.crossVectors(this.toSun, this.right);
  }

  /** The boxes go along in steps of whole texels, so that the edges of shadows do not crawl. */
  follow(eye: Vector3, nose: Vector3): void {
    const { right, over, toSun, at } = this;
    const frame = this.frame++;
    for (const [i, box] of this.boxes.entries()) {
      // One at a time. One that was due and not drawn, as all are at first, still is.
      box.isDue ||= (frame + i) % this.spec.every[i]! === 0;
      if (!box.isDue) continue;
      const { half, texel, middle, view } = box;
      at.copy(eye).addScaledVector(nose, half * TUNING.ahead);
      const x = Math.round(at.dot(right) / texel) * texel;
      const y = Math.round(at.dot(over) / texel) * texel;
      const z = at.dot(toSun);
      middle
        .set(0, 0, 0)
        .addScaledVector(right, x)
        .addScaledVector(over, y)
        .addScaledVector(toSun, z);
      const k = 1 / half;
      view.set(
        ...[right.x * k, right.y * k, right.z * k, -x * k],
        ...[over.x * k, over.y * k, over.z * k, -y * k],
        ...[-toSun.x * k, -toSun.y * k, -toSun.z * k, z * k],
        ...([0, 0, 0, 1] as const),
      );
    }
  }

  /** Whether a ball can throw a shadow into a box. */
  touches({ half, middle }: ShadeBox, x: number, y: number, z: number, radius: number): boolean {
    const [dx, dy, dz] = [x - middle.x, y - middle.y, z - middle.z];
    const { right, over, toSun } = this;
    const wide = half + radius;
    return (
      Math.abs(dx * right.x + dy * right.y + dz * right.z) < wide &&
      Math.abs(dx * over.x + dy * over.y + dz * over.z) < wide &&
      dx * toSun.x + dy * toSun.y + dz * toSun.z > -wide
    );
  }

  dispose(): void {
    for (const { target } of this.boxes) {
      target.depthTexture?.dispose();
      target.dispose();
    }
  }
}
