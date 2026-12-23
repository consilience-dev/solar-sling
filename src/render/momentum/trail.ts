import {
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import ribbonFrag from './glsl/ribbon.frag.glsl?raw';
import ribbonVert from './glsl/ribbon.vert.glsl?raw';
import { BOOST } from './hud';
import type { FlightPose } from './pose';

const TUNING = {
  capacity: 72,
  /** Seconds between two points of the ribbon, at most one per frame. */
  every: 1 / 60,
  /** How fast it streams out of the engine, cu/s. With `life` this is the length. */
  speed: 34,
  /**
   * The ribbon flies along with the ship, because the ship covers its own length forty times a second.
   * It keeps this much of the drift, so a drifting ship leaves it slanting.
   */
  carry: 0.86,
  tail: 2.4,
  /** Of the light, by what the engine does. */
  coast: { life: 0.22, gain: 0.55, width: 0.45 },
  thrust: { life: 0.8, gain: 1.5, width: 0.85 },
  boost: { life: 0.95, gain: 2.6, width: 1.9, seconds: 0.3 },
  /** Half width at the engine, as a share of the full one. It opens over the first part of its life. */
  open: 0.45,
  /** It fades this close to the camera, cu, so that it never washes over the picture. */
  near: { from: 5, to: 16 },
};
const FIRE = new Color(0.16, 0.55, 1);

interface Point {
  p: Vector3;
  v: Vector3;
  color: Color;
  gain: number;
  width: number;
  life: number;
  age: number;
}

/** The ribbon of light behind the engine. It starts opposite the nose and bends with every turn. */
export class BoostTrail {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  readonly points: Point[] = [];
  private since = 0;
  private kick = 0;
  private readonly position: Float32BufferAttribute;
  private readonly color: Float32BufferAttribute;
  private readonly a = new Vector3();
  private readonly side = new Vector3();

  constructor(ctx: RenderContext) {
    const n = TUNING.capacity + 1;
    this.position = new Float32BufferAttribute(n * 6, 3);
    this.color = new Float32BufferAttribute(n * 8, 4);
    this.position.setUsage(DynamicDrawUsage);
    this.color.setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aColor', this.color);
    const index: number[] = [];
    for (let i = 0; i < n - 1; i++)
      index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    geometry.setIndex(index);
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: ribbonVert,
        fragmentShader: ctx.glsl(ribbonFrag),
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: 2,
      }),
    );
    this.object.name = 'boost-trail';
    this.object.frustumCulled = false;
    this.object.renderOrder = 58;
  }

  /** The next stretch is thick and yellow. */
  boost(): void {
    this.kick = TUNING.boost.seconds;
  }

  update(pose: FlightPose, thrusting: boolean, eye: Vector3, dt: number): void {
    const { points } = this;
    for (const q of points) {
      q.age += dt / q.life;
      q.p.addScaledVector(q.v, dt);
    }
    while (points.length > 0 && points[points.length - 1]!.age >= 1) points.pop();

    this.since += dt;
    if (this.since >= TUNING.every * 0.99 || points.length === 0) {
      this.since = 0;
      const kicked = this.kick > 0;
      const { life, gain, width } = kicked
        ? TUNING.boost
        : thrusting
          ? TUNING.thrust
          : TUNING.coast;
      const v = pose.velocity.clone().multiplyScalar(TUNING.carry);
      v.z = pose.velocity.z;
      v.addScaledVector(pose.push, -TUNING.speed);
      const p = pose.position.clone().addScaledVector(pose.push, -TUNING.tail);
      points.unshift({ p, v, color: kicked ? BOOST : FIRE, gain, width, life, age: 0 });
      if (points.length > TUNING.capacity) points.pop();
    }
    this.kick = Math.max(0, this.kick - dt);
    this.build(pose, eye);
  }

  private build(pose: FlightPose, eye: Vector3): void {
    const { points, a, side, position, color } = this;
    const { open, near, tail } = TUNING;
    const head = points[0]!;
    // One more point at the engine itself, so that the ribbon never comes off the ship.
    const engine = a.copy(pose.position).addScaledVector(pose.push, -tail).clone();
    const n = points.length + 1;
    for (let i = 0; i < n; i++) {
      const q = i === 0 ? head : points[i - 1]!;
      const p = i === 0 ? engine : q.p;
      const before = i <= 1 ? engine : points[i - 2]!.p;
      const after = i < n - 1 ? points[i]!.p : p;
      side.copy(before).sub(after);
      if (side.lengthSq() < 1e-6) side.copy(pose.push);
      a.copy(eye).sub(p);
      const distance = a.length();
      side.cross(a);
      if (side.lengthSq() < 1e-9) side.set(1, 0, 0);
      const age = Math.min(1, i === 0 ? 0 : q.age);
      side.normalize().multiplyScalar(q.width * (open + (1 - open) * Math.min(1, age * 3)));
      const clear = Math.min(1, Math.max(0, (distance - near.from) / (near.to - near.from)));
      const light = i === n - 1 ? 0 : q.gain * (1 - age) ** 1.5 * clear;
      for (const k of [-1, 1]) {
        const at = 2 * i + (k + 1) / 2;
        position.setXYZ(at, p.x + k * side.x, p.y + k * side.y, p.z + k * side.z);
        color.setXYZW(at, q.color.r * light, q.color.g * light, q.color.b * light, k);
      }
    }
    position.needsUpdate = color.needsUpdate = true;
    this.object.geometry.setDrawRange(0, 6 * (n - 1));
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
