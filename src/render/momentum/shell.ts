import {
  AdditiveBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import fieldVert from './glsl/field.vert.glsl?raw';
import shellFrag from './glsl/shell.frag.glsl?raw';
import type { FlightPose } from './pose';

const TUNING = {
  gain: 0.9,
  /** Its light goes out over the last of its time, s. Its size is true to the end. */
  fades: 0.07,
  /** The color of a dodge's, and of its one blink as the sling's line parts, which is over after `blinks` seconds. */
  dodge: [0.72, 1, 1],
  parted: [1, 0.42, 0.04],
  blinks: 0.3,
  /** The blink stays close to the hull, for the size of a dodge's shell says what it bursts. */
  close: 0.66,
};

/**
 * The field that a dodge wraps round the hull. Its size is the model's own, so that a small rock that touches it in the
 * picture is one that bursts. The sling's line is the same field, so the shell blinks once as that parts.
 */
export class DodgeShell {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly light = { value: 0 };
  /** Seconds. */
  private left = 0;
  private blink = 0;
  private readonly color = { value: new Vector3() };

  constructor(ctx: RenderContext) {
    this.object = new Mesh(
      new SphereGeometry(1, 48, 32),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, vertexShader: fieldVert, fragmentShader: shellFrag },
        uniforms: { uTime: ctx.shared.uTime, uLight: this.light, uColor: this.color },
        defines: { GAIN: TUNING.gain.toFixed(3) },
        ...{ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide },
      }),
    );
    this.object.name = 'dodge-shell';
    this.object.frustumCulled = false;
    this.object.renderOrder = 55;
    this.object.visible = false;
  }

  /** A dodge begins. The state keeps the shell's own clock to itself, so this one runs beside it. */
  wrap(): void {
    this.left = momentum.FLIGHT_TUNING.dodgeSafeSeconds;
  }

  /** The sling's line has parted. */
  parted(): void {
    this.blink = TUNING.blinks;
  }

  settle(): void {
    this.left = this.blink = 0;
  }

  update({ position, attitude }: FlightPose, dt: number): void {
    const { object } = this;
    const dodges = this.left > 0;
    object.visible = dodges || this.blink > 0;
    if (!object.visible) return;
    const { radius, dodgeShell } = momentum.FLIGHT_TUNING;
    this.light.value = dodges
      ? Math.min(1, this.left / TUNING.fades)
      : (this.blink / TUNING.blinks) ** 2;
    this.color.value.fromArray(dodges ? TUNING.dodge : TUNING.parted);
    object.position.copy(position);
    object.quaternion.copy(attitude);
    object.scale.setScalar((radius + dodgeShell) * (dodges ? 1 : TUNING.close));
    this.left -= dt;
    this.blink -= dt;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
