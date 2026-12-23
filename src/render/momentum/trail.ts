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
  capacity: 130,
  /** Seconds between two points of the ribbon, and how long each stays. */
  every: 1 / 45,
  life: 2.5,
  /** Always there, bright while the engine pushes, thick and yellow for a moment after a boost. */
  coast: { gain: 0.42, width: 0.32 },
  thrust: { gain: 1.35, width: 0.62 },
  boost: { gain: 2.4, width: 0.85, seconds: 0.3 },
  /** Shorter steps than this are left out, so that a hanging ship does not knot its ribbon, cu. */
  step: 0.4,
  /** It fades this close to the camera, cu, so that it never washes over the picture. */
  near: { from: 5, to: 13 },
};
const FIRE = new Color(0.16, 0.55, 1);

interface Point {
  p: Vector3;
  color: Color;
  gain: number;
  width: number;
  age: number;
}

/** A ribbon of light along the way that the ship has flown. It lies still among the rocks and rings. */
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

  /** Forgets where the ship was. */
  clear(): void {
    this.points.length = 0;
    this.kick = this.since = 0;
    this.object.geometry.setDrawRange(0, 0);
  }

  /** The next stretch is thick and yellow. */
  boost(): void {
    this.kick = TUNING.boost.seconds;
  }

  update(pose: FlightPose, thrusting: boolean, eye: Vector3, dt: number): void {
    const { points } = this;
    for (const q of points) q.age += dt / TUNING.life;
    while (points.length > 0 && points[points.length - 1]!.age >= 1) points.pop();

    this.since += dt;
    const last = points[0];
    const moved = !last || last.p.distanceTo(pose.position) > TUNING.step;
    if (moved && (!last || this.since >= TUNING.every * 0.99)) {
      this.since = 0;
      const kicked = this.kick > 0;
      const { gain, width } = kicked ? TUNING.boost : thrusting ? TUNING.thrust : TUNING.coast;
      const color = kicked ? BOOST : FIRE;
      points.unshift({ p: pose.position.clone(), color, gain, width, age: 0 });
      if (points.length > TUNING.capacity) points.pop();
    }
    this.kick = Math.max(0, this.kick - dt);
    this.build(pose, eye);
  }

  private build(pose: FlightPose, eye: Vector3): void {
    const { points, a, side, position, color } = this;
    const { near } = TUNING;
    const head = points[0];
    if (!head) return;
    // One more point at the ship itself, so that the ribbon never comes off it.
    const engine = pose.position;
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
      side.normalize().multiplyScalar(q.width);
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
