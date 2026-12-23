import { AdditiveBlending, DoubleSide, GLSL3, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import fieldVert from './glsl/field.vert.glsl?raw';
import shellFrag from './glsl/shell.frag.glsl?raw';
import type { FlightPose } from './pose';

const TUNING = {
  gain: 0.9,
  /** Its light goes out over the last of its time, s. Its size is true to the end. */
  fades: 0.07,
};

/**
 * The field that a dodge wraps round the hull. Its size is the model's own, so that a small rock that touches it in the
 * picture is one that bursts.
 */
export class DodgeShell {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly light = { value: 0 };
  /** Seconds. */
  private left = 0;

  constructor(ctx: RenderContext) {
    this.object = new Mesh(
      new SphereGeometry(1, 48, 32),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, vertexShader: fieldVert, fragmentShader: shellFrag },
        uniforms: { uTime: ctx.shared.uTime, uLight: this.light },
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

  settle(): void {
    this.left = 0;
  }

  update({ position, attitude }: FlightPose, dt: number): void {
    const { object } = this;
    object.visible = this.left > 0;
    if (!object.visible) return;
    const { radius, dodgeShell } = momentum.FLIGHT_TUNING;
    this.light.value = Math.min(1, this.left / TUNING.fades);
    object.position.copy(position);
    object.quaternion.copy(attitude);
    object.scale.setScalar(radius + dodgeShell);
    this.left -= dt;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
