import {
  AdditiveBlending,
  type Camera,
  GLSL3,
  Group,
  IcosahedronGeometry,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { map } from '@/sim';
import type { RenderContext } from '../../core/types';
import faceFrag from './glsl/face.frag.glsl?raw';
import faceVert from './glsl/face.vert.glsl?raw';
import lightFrag from './glsl/light.frag.glsl?raw';
import lightVert from './glsl/light.vert.glsl?raw';

const TUNING = {
  /** As fine as this the ball looks round from right over it. */
  detail: 40,
  /** Its glow reaches this many radii. */
  wide: 5,
  /** The visor darkens as the ship comes close, between these distances in radii. What is left of the light of the face and of the glow. */
  visor: { from: 5, to: 1.9, face: 0.4, glow: 0.3 },
};

/** The white dwarf in the middle: its searing face, and the glow round it. It turns with its field. */
export class FedFace {
  readonly object = new Group();
  private readonly face: Mesh<IcosahedronGeometry, ShaderMaterial>;
  private readonly light: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly visor = { value: 1 };
  private readonly glow = { value: 1 };
  private readonly clock = { value: 0 };
  private readonly eye = new Vector3();

  constructor(
    ctx: RenderContext,
    readonly w: map.Whirlpool,
  ) {
    this.object.name = 'fed-face';
    const upright = new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(w.normal[0], w.normal[1], -w.normal[2]),
    );
    const shared = {
      ...ctx.shared,
      ...{ uClock: this.clock, uSpin: { value: w.spin }, uLatitude: { value: w.caps.latitude } },
      ...{ uVisor: this.visor, uGlow: this.glow, uRim: { value: w.rim / w.radius } },
    };
    this.face = new Mesh(
      new IcosahedronGeometry(w.radius, TUNING.detail),
      new ShaderMaterial({
        ...{ name: 'fed-star-face', glslVersion: GLSL3, uniforms: shared },
        ...{ vertexShader: ctx.glsl(faceVert), fragmentShader: ctx.glsl(faceFrag) },
        defines: { RADIUS: w.radius.toFixed(3) },
      }),
    );
    this.face.quaternion.copy(upright);
    this.light = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        ...{ name: 'fed-star-light', glslVersion: GLSL3, uniforms: shared },
        ...{ vertexShader: ctx.glsl(lightVert), fragmentShader: ctx.glsl(lightFrag) },
        defines: { RADIUS: w.radius.toFixed(3), WIDE: TUNING.wide.toFixed(3) },
        ...{ transparent: true, blending: AdditiveBlending, depthWrite: false },
      }),
    );
    this.light.renderOrder = 43;
    for (const part of [this.face, this.light]) {
      part.name = part.material.name;
      part.frustumCulled = false;
      this.object.add(part);
    }
  }

  update({ camera, time }: { camera: Camera; time: number }): void {
    const { from, to, face, glow } = TUNING.visor;
    const away =
      this.eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.object.position) /
      this.w.radius;
    const t = Math.min(1, Math.max(0, (from - away) / (from - to)));
    const close = t * t * (3 - 2 * t);
    this.visor.value = 1 + (face - 1) * close;
    this.glow.value = 1 + (glow - 1) * close;
    this.clock.value = time;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of [this.face, this.light]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
