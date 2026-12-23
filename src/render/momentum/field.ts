import { AdditiveBlending, DoubleSide, GLSL3, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import type { RenderContext } from '../core/types';
import fieldFrag from './glsl/field.frag.glsl?raw';
import fieldVert from './glsl/field.vert.glsl?raw';
import type { FlightPose } from './pose';

/** The ship's elastic field: a bubble under the belly that is only seen while something presses it. */
const TUNING = {
  /** Its width beside the ship and how far it hangs down, free and fully pressed, cu. */
  wide: [6, 8.5] as const,
  deep: [7, 2.6] as const,
  /** How far under the ship's middle it begins, cu. */
  below: 0.6,
  /** How fast it follows the pressing, 1/s. */
  rate: 18,
  gain: 0.85,
};

export class BellyField {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly press = { value: 0 };

  constructor(ctx: RenderContext) {
    // The lower half of a ball.
    const geometry = new SphereGeometry(1, 48, 20, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2);
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        name: 'belly-field',
        glslVersion: GLSL3,
        vertexShader: fieldVert,
        fragmentShader: fieldFrag,
        uniforms: { uTime: ctx.shared.uTime, uPress: this.press },
        defines: { GAIN: TUNING.gain.toFixed(3) },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    this.object.name = 'belly-field';
    this.object.frustumCulled = false;
    this.object.renderOrder = 55;
    this.object.visible = false;
  }

  update({ position, up, attitude }: FlightPose, press: number, dt: number): void {
    const { wide, deep, below, rate } = TUNING;
    this.press.value += (press - this.press.value) * (1 - Math.exp(-rate * dt));
    const p = this.press.value;
    const { object } = this;
    object.visible = p > 0.01;
    object.position.copy(position).addScaledVector(up, -below);
    object.quaternion.copy(attitude);
    const across = wide[0] + (wide[1] - wide[0]) * p;
    object.scale.set(across, deep[0] + (deep[1] - deep[0]) * p, across);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
