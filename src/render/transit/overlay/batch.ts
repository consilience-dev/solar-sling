import {
  type BufferGeometry,
  type Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type IUniform,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Vector3,
} from 'three';
import { OVERLAY_LAYER } from '../../core/overlay';

/** Uniforms every overlay shader shares. */
export interface OverlayUniforms {
  [name: string]: IUniform;
  /** System units covered by one screen pixel. */
  uSuPerPx: IUniform<number>;
  uTime: IUniform<number>;
  /** Ship position and drawn radius. Lines fade out here, so nothing is drawn across the saucer. */
  uShip: IUniform<Vector3>;
  /** Position and radius of every body, for orbit lines to pass behind. */
  uBodies: IUniform<Vector3[]>;
}

const FLOATS = 4;

/**
 * A growable-by-frame list of instances drawn in one call. Marks are rebuilt every frame from the sim
 * state: `begin`, any number of `push`, `end`. Nothing is allocated after construction.
 * Colour is premultiplied, so one draw can mix opaque marks (alpha 1) and pure glow (alpha 0).
 */
export class MarkBatch {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  count = 0;
  private readonly data: Float32Array;
  private readonly buffer: InstancedInterleavedBuffer;
  private readonly stride: number;

  constructor(
    name: string,
    base: BufferGeometry,
    attributes: readonly string[],
    private readonly capacity: number,
    uniforms: OverlayUniforms,
    vertexShader: string,
    fragmentShader: string,
    order: number,
  ) {
    this.stride = attributes.length * FLOATS;
    this.data = new Float32Array(capacity * this.stride);
    this.buffer = new InstancedInterleavedBuffer(this.data, this.stride);
    this.buffer.setUsage(DynamicDrawUsage);
    const geometry = new InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.getAttribute('position'));
    attributes.forEach((attribute, i) => {
      geometry.setAttribute(
        attribute,
        new InterleavedBufferAttribute(this.buffer, FLOATS, i * FLOATS),
      );
    });
    geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      name: `transit-${name}`,
      glslVersion: GLSL3,
      uniforms,
      defines: { MAX_BODIES: uniforms.uBodies.value.length },
      vertexShader,
      fragmentShader,
      side: DoubleSide, // strips run either way round
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.layers.set(OVERLAY_LAYER);
  }

  begin(): void {
    this.count = 0;
  }

  /** Returns the write offset for a new instance, or -1 when full. */
  protected slot(): number {
    return this.count < this.capacity ? this.count++ * this.stride : -1;
  }
  protected write4(at: number, a: number, b: number, c: number, d: number): void {
    this.data[at] = a;
    this.data[at + 1] = b;
    this.data[at + 2] = c;
    this.data[at + 3] = d;
  }
  protected writeColor(at: number, color: Color, alpha: number, gain = 1): void {
    this.write4(at, color.r * gain, color.g * gain, color.b * gain, alpha);
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * this.stride);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
