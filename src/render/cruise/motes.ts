import {
  AdditiveBlending,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { C_CU } from '@/contracts';
import { makeRng } from '@/core/prng';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import frag from './glsl/motes.frag.glsl?raw';
import vert from './glsl/motes.vert.glsl?raw';
import type { CruisePose } from './pose';

const TUNING = { count: 900, brightness: [0.6, 3] as const };
const DEFINES = {
  MOTE_BOX: '260.0',
  /** Seconds of the camera's exposure. */
  MOTE_EXPOSURE: '0.03',
  MOTE_SIZE: '0.05',
};

/** Fine dust streaming past the ship: the honest version of warp streaks. */
export class CruiseMotes {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly velocity = { value: new Vector3() };
  private readonly ship = { value: new Vector3() };
  private readonly pxPerUnit = { value: 1 };

  constructor(ctx: RenderContext, seed: number) {
    const count = Math.round(TUNING.count * TIERS[ctx.quality.tier].particles);
    const rng = makeRng(seed).fork('cruise-motes');
    const motes = new Float32Array(count * 4);
    const [lo, hi] = TUNING.brightness;
    for (let i = 0; i < count; i++) {
      motes.set([rng.float(), rng.float(), rng.float(), lo + (hi - lo) * rng.float() ** 3], i * 4);
    }
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('aMote', new InstancedBufferAttribute(motes, 4));
    geometry.instanceCount = count;
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(vert),
      fragmentShader: frag,
      uniforms: {
        ...ctx.shared,
        uVelocity: this.velocity,
        uShip: this.ship,
        uPxPerUnit: this.pxPerUnit,
      },
      defines: DEFINES,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: 2,
    });
    this.object = new Mesh(geometry, material);
    this.object.name = 'cruise-motes';
    this.object.frustumCulled = false;
    this.object.renderOrder = 50;
  }

  update(pose: CruisePose, speedFloor: number, camera: PerspectiveCamera): void {
    const speed = C_CU * (speedFloor + (1 - speedFloor) * pose.beta);
    this.velocity.value.copy(pose.heading).multiplyScalar(speed);
    this.ship.value.copy(pose.position);
    this.pxPerUnit.value = Math.tan((camera.fov * Math.PI) / 360) / 540;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
