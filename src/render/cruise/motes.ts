import {
  AdditiveBlending,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import frag from './glsl/motes.frag.glsl?raw';
import vert from './glsl/motes.vert.glsl?raw';
import type { CruisePose } from './pose';

const TUNING = {
  brightness: [0.6, 3] as const,
  /** Brightness at a standstill, per cu/s of speed on screen, and at most. */
  gain: { rest: 0.4, perSpeed: 0.0024, max: 1.6 },
  /**
   * With `rings` the dust is how a pilot judges speed, so it goes from almost nothing to a storm: `more` is
   * added at `at` cu/s and grows faster than the speed.
   */
  open: { rest: 0.12, more: 0.55, at: 160, power: 1.6, max: 3 },
};

/**
 * Three depths of dust. Streaks close to the ship carry the speed, fine dust fills the space, and
 * large grains far out slide slowly past, which shows how wide the space is.
 * BOX is the size of the repeating volume in cu, EXPOSURE the camera's exposure in seconds, SIZE the
 * grain in cu, and HOLD how much of its light a long streak keeps.
 */
const LAYERS = [
  { name: 'near', count: 420, box: 130, exposure: 0.05, size: 0.05, maxPx: 3.4, hold: 30 },
  { name: 'dust', count: 900, box: 280, exposure: 0.03, size: 0.05, maxPx: 2.6, hold: 8 },
  { name: 'far', count: 700, box: 1500, exposure: 0.03, size: 0.5, maxPx: 2, hold: 12 },
] as const;
/** More dust round a ring, so that closing on it is felt as flow past the ship. NEAR and FAR are its edges, cu. */
const RING_DUST = {
  ...{ name: 'ring', count: 1300, box: 260, exposure: 0.035, size: 0.07, maxPx: 3, hold: 14 },
  ...{ near: 130, far: 300 },
} as const;

/** Dust streaming past the ship: the honest version of warp streaks. */
export class CruiseMotes {
  readonly object = new Group();
  private readonly velocity = { value: new Vector3() };
  private readonly ship = { value: new Vector3() };
  private readonly pxPerUnit = { value: 1 };
  private readonly gain = { value: 1 };

  private readonly isOpen: boolean;
  private readonly ring = { value: new Vector3(0, 0, 1e9) };

  /** With `rings`, there is more dust near the place given to `setRing`. */
  constructor(ctx: RenderContext, seed: number, rings = false) {
    this.isOpen = rings;
    this.object.name = 'cruise-motes';
    const rng = makeRng(seed).fork('cruise-motes');
    const [lo, hi] = TUNING.brightness;
    const motes: number[] = [];
    const grains: number[] = [];
    const layers: number[] = [];
    for (const layer of rings ? [...LAYERS, RING_DUST] : LAYERS) {
      const count = Math.round(layer.count * TIERS[ctx.quality.tier].particles);
      const { box, exposure, size, maxPx, hold } = layer;
      for (let i = 0; i < count; i++) {
        const light = lo + (hi - lo) * rng.float() ** 3;
        motes.push(rng.float(), rng.float(), rng.float(), light);
        grains.push(box, exposure, size, maxPx);
        layers.push(hold, 'near' in layer ? 1 : 0);
      }
    }
    // All of them in one draw call.
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('aMote', new InstancedBufferAttribute(new Float32Array(motes), 4));
    geometry.setAttribute('aGrain', new InstancedBufferAttribute(new Float32Array(grains), 4));
    geometry.setAttribute('aLayer', new InstancedBufferAttribute(new Float32Array(layers), 2));
    geometry.instanceCount = motes.length / 4;
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(vert),
      fragmentShader: frag,
      uniforms: {
        ...ctx.shared,
        uVelocity: this.velocity,
        uShip: this.ship,
        uPxPerUnit: this.pxPerUnit,
        uGain: this.gain,
        uRing: this.ring,
        uRingEdges: { value: new Vector2(RING_DUST.near, RING_DUST.far) },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: 2,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'cruise-motes-all';
    mesh.frustumCulled = false;
    mesh.renderOrder = 50;
    this.object.add(mesh);
  }

  setRing(at: Vector3 | undefined): void {
    if (at) this.ring.value.copy(at);
    else this.ring.value.set(0, 0, 1e9);
  }

  /** `speed` is what the player sees, cu per real second. */
  update(pose: CruisePose, speed: number, camera: PerspectiveCamera): void {
    const { gain, open } = TUNING;
    this.velocity.value.copy(pose.heading).multiplyScalar(speed);
    this.ship.value.copy(pose.position);
    this.pxPerUnit.value = Math.tan((camera.fov * Math.PI) / 360) / 540;
    this.gain.value = this.isOpen
      ? Math.min(open.max, open.rest + open.more * (speed / open.at) ** open.power)
      : Math.min(gain.max, gain.rest + gain.perSpeed * speed);
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const mesh of this.object.children as Array<
      Mesh<InstancedBufferGeometry, ShaderMaterial>
    >) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
