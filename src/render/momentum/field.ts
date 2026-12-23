import {
  AdditiveBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import fieldFrag from './glsl/field.frag.glsl?raw';
import fieldVert from './glsl/field.vert.glsl?raw';
import { pointOn } from './points';
import type { FlightPose } from './pose';

/** The ship's elastic field, which is only seen while something presses it. */
const TUNING = {
  gain: 0.85,
  /** A bubble under the belly. */
  belly: {
    /** Its width beside the ship and how far it hangs down, free and fully pressed, cu. */
    wide: [6, 8.5] as const,
    deep: [7, 2.6] as const,
    /** How fast it follows the pressing, 1/s. */
    rate: 18,
  },
  /** A stall throws it wide open like a sea anchor, on the side that the ship travels to. */
  dish: {
    /** Half its width as it opens and when it is open, and how deep it is, cu. */
    wide: [4, 9.5] as const,
    deep: 3.5,
    /** How far from the ship's middle its bottom is, cu. */
    away: 7,
    /** Seconds in which it opens, and in which it fades at the end. */
    opens: 0.15,
    fades: 0.25,
    /** Below this speed the ship has no travel to turn it to, cu/s. */
    still: 4,
  },
};

const DOWN = new Vector3(0, -1, 0);

/** Half a ball with its bottom at -y, drawn as a honeycomb of light. */
class FieldShell {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  protected readonly press = { value: 0 };

  constructor(ctx: RenderContext, name: string) {
    const geometry = new SphereGeometry(1, 48, 20, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2);
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        name,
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
    this.object.name = name;
    this.object.frustumCulled = false;
    this.object.renderOrder = 55;
    this.object.visible = false;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}

/** What a hull presses in a glide. */
export class BellyField extends FieldShell {
  constructor(ctx: RenderContext) {
    super(ctx, 'belly-field');
  }

  update(pose: FlightPose, press: number, dt: number): void {
    const { wide, deep, rate } = TUNING.belly;
    this.press.value += (press - this.press.value) * (1 - Math.exp(-rate * dt));
    const p = this.press.value;
    const { object } = this;
    object.visible = p > 0.01;
    pointOn(pose, 'belly', object.position);
    object.quaternion.copy(pose.attitude);
    const across = wide[0] + (wide[1] - wide[0]) * p;
    object.scale.set(across, deep[0] + (deep[1] - deep[0]) * p, across);
  }
}

/** What brakes the ship in a stall: it stands against the travel, wherever the nose points. */
export class StallDish extends FieldShell {
  private readonly way = new Vector3(0, 0, -1);
  private readonly through = new Vector3();
  private last = 0;
  /** How long the whole stall is, s. */
  private whole = 0;

  constructor(ctx: RenderContext) {
    super(ctx, 'stall-dish');
  }

  /** `left` is what is left of the stall, s. */
  update({ position, velocity }: FlightPose, left: number, gas: Readonly<momentum.Dir>): void {
    const { wide, deep, away, opens, fades, still } = TUNING.dish;
    const { object, way } = this;
    // It keeps the side that it opened on: at the end there is no travel left to tell.
    if (left > this.last) {
      this.whole = left;
      // A stall is drag on the gas that the ship is in, so it stands against the way through that.
      const through = this.through.copy(velocity);
      through.x -= gas[0];
      through.y -= gas[1];
      through.z += gas[2];
      if (through.length() > still) way.copy(through.normalize());
    }
    this.last = left;
    object.visible = left > 0;
    if (left <= 0) return;
    const open = Math.min(1, (this.whole - left) / opens);
    this.press.value = Math.min(1, left / fades) * open;
    object.quaternion.setFromUnitVectors(DOWN, way);
    // The middle of the ball lies behind the bottom of the dish by its depth.
    object.position.copy(position).addScaledVector(way, away - deep);
    const across = wide[0] + (wide[1] - wide[0]) * open * (2 - open);
    object.scale.set(across, deep, across);
  }
}
