import {
  type BufferGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  type Object3D,
  Quaternion,
  type ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import { crowdOf } from './nets';
import { faceWay, heightAt, type RockShape } from './shape';

/**
 * The ground of a rock so large that the ship is close to it. Its faces are cut into squares, and those into smaller
 * ones where the eye is near, each with the same net. A corner moves onto the lines of the next coarser net before
 * that takes over, by its own distance, so that squares of different sizes fit and nothing jumps.
 */

/** Parts along a square. A power of two. */
export const PATCH = 16;

const TUNING = {
  /** Most squares in one frame. */
  most: 3000,
  /**
   * The finest net goes at least so many squares far. With less, a square would border on one of half its size where it
   * has begun to turn into the next coarser net itself, and there would be gaps.
   */
  least: 6.4 * PATCH,
  /** Relief inside a square, as a share of its width, for the ball that is looked at instead of it. */
  relief: 0.35,
} as const;

/** Whether a ball in the world can be in the picture. */
type Sees = (ball: Sphere) => boolean;

interface Square {
  /** Its middle, for a rock of size 1, and the radius of a ball round it. */
  middle: Vector3;
  radius: number;
}

export class Ground {
  private readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly rows: InstancedBufferAttribute;
  private readonly squares: InstancedBufferAttribute;
  private readonly known = new Map<number, Square>();
  private count = 0;
  private readonly local = new Vector3();
  private readonly back = new Quaternion();
  private readonly ball = new Sphere();

  constructor(
    one: BufferGeometry,
    private readonly material: ShaderMaterial,
    private readonly shape: RockShape,
    private readonly fine: number,
    into: Object3D,
  ) {
    const geometry = crowdOf(one);
    const list = (size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(TUNING.most * size), size);
      return a.setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    };
    this.rows = list(2);
    this.squares = list(4);
    geometry.setAttribute('aRock', this.rows);
    geometry.setAttribute('aSquare', this.squares);
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    into.add(this.mesh);
  }

  get triangles(): number {
    return this.count * PATCH * PATCH * 2;
  }

  clear(): void {
    this.count = 0;
  }

  /** `px` is how wide a side of a square may be, with `perRadian` pixels to a radian. Each net goes twice as far as the last. */
  add(
    row: number,
    place: { at: Vector3; size: number; turn: Quaternion },
    eye: Vector3,
    perRadian: number,
    px: number,
    sees: Sees | null,
  ): void {
    const { local, back } = this;
    const side = (place.size * Math.PI) / 2 / this.fine;
    const reach = side * Math.max(perRadian / px, TUNING.least);
    back.copy(place.turn).invert();
    local.copy(eye).sub(place.at).divideScalar(place.size).applyQuaternion(back);
    this.material.uniforms.uReach!.value = reach;
    const near = reach / place.size;
    const whole = this.fine / PATCH;
    for (let face = 0; face < 6; face++) this.look(row, place, face, 0, 0, whole, near, sees);
  }

  /** One square, `step` corners of the finest net for each one of its own; or, if the eye is near, its four quarters. */
  private look(
    row: number,
    place: { at: Vector3; size: number; turn: Quaternion },
    face: number,
    x: number,
    y: number,
    step: number,
    near: number,
    sees: Sees | null,
  ): void {
    const { middle, radius } = this.square(face, x, y, step);
    if (sees) {
      const { center } = this.ball;
      center.copy(middle).applyQuaternion(place.turn).multiplyScalar(place.size).add(place.at);
      this.ball.radius = radius * place.size;
      if (!sees(this.ball)) return;
    }
    const off = this.local.distanceTo(middle) - radius;
    if (step > 1 && off < near * step * 0.5) {
      const half = step / 2;
      const by = half * PATCH;
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const)
        this.look(row, place, face, x + i * by, y + j * by, half, near, sees);
      return;
    }
    if (this.count >= TUNING.most) return;
    const n = this.count++;
    this.rows.setXY(n, row, 0);
    this.squares.setXYZW(n, face, x, y, step);
  }

  private square(face: number, x: number, y: number, step: number): Square {
    const { fine, known } = this;
    // Sizes are powers of two and places are whole, so this names a square.
    const key = ((face * (fine + 1) + x) * (fine + 1) + y) * 16 + Math.log2(step);
    let own = known.get(key);
    if (!own) {
      const wide = PATCH * step;
      const at = (t: number) => (t / fine) * 2 - 1;
      const way = faceWay(face, at(x + wide / 2), at(y + wide / 2));
      const r = heightAt(this.shape, way);
      const middle = new Vector3(...way)
        .multiplyScalar(r)
        .multiply(new Vector3(...this.shape.stretch));
      const side = ((Math.PI / 2) * wide * r * Math.max(...this.shape.stretch)) / fine;
      own = { middle, radius: side * (Math.SQRT1_2 + TUNING.relief) };
      known.set(key, own);
    }
    return own;
  }

  finish(): void {
    const { mesh, count } = this;
    mesh.visible = count > 0;
    mesh.geometry.instanceCount = count;
    for (const list of [this.rows, this.squares]) {
      list.clearUpdateRanges();
      list.addUpdateRange(0, count * list.itemSize);
      list.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
