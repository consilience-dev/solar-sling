import {
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  Group,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type IUniform,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three';
import { toOverlay } from '../../core/overlay';
import type { RenderContext } from '../../core/types';
import { stripGeometry } from '../overlay/rings';
import common from './glsl/hazard-common.glsl?raw';
import vert from './glsl/sector.vert.glsl?raw';

const TUNING = {
  /** Under every other gameplay mark. */
  overlayOrder: 5,
  droppedOctaves: { low: 2, medium: 1, high: 0, ultra: 0 },
};
const ATTRIBUTES = ['iFrame', 'iArc', 'iParams', 'iMore'] as const;
const FLOATS = 4;
const STRIDE = ATTRIBUTES.length * FLOATS;

export interface SectorOptions {
  frag: string;
  capacity: number;
  /** World z of the painted pass. */
  z: number;
  /** Extra su drawn around each slice for soft light and line width. */
  pad: number;
  segments: number;
  passes: ReadonlyArray<'world' | 'overlay'>;
  uniforms: Record<string, IUniform>;
}

/**
 * Slices of a ring (wedges, arcs, full discs), drawn once into the painted world and once as crisp gameplay marks
 * from the same numbers, so the glow and the outline of a hazard can never disagree.
 */
export class SectorBatch {
  readonly object = new Group();
  private count = 0;
  private readonly data: Float32Array;
  private readonly buffer: InstancedInterleavedBuffer;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly materials: ShaderMaterial[] = [];

  constructor(
    name: string,
    ctx: RenderContext,
    private readonly options: SectorOptions,
  ) {
    const { geometry } = this;
    this.data = new Float32Array(options.capacity * STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE);
    this.buffer.setUsage(DynamicDrawUsage);
    const strip = stripGeometry(options.segments);
    geometry.index = strip.index;
    geometry.setAttribute('position', strip.getAttribute('position'));
    ATTRIBUTES.forEach((attribute, i) => {
      geometry.setAttribute(
        attribute,
        new InterleavedBufferAttribute(this.buffer, FLOATS, i * FLOATS),
      );
    });
    geometry.instanceCount = 0;
    const DROPPED_OCTAVES = TUNING.droppedOctaves[ctx.quality.tier];
    ctx.registerChunk('transit-hazard', common);
    for (const pass of options.passes) {
      const overlay = pass === 'overlay';
      const material = new ShaderMaterial({
        name: `hazard-${name}-${pass}`,
        glslVersion: GLSL3,
        vertexShader: vert,
        fragmentShader: ctx.glsl(options.frag),
        defines: overlay ? { DROPPED_OCTAVES, OVERLAY: '' } : { DROPPED_OCTAVES },
        uniforms: {
          ...options.uniforms,
          uPad: { value: options.pad },
          uSegments: { value: options.segments },
        },
        side: DoubleSide,
        transparent: true,
        depthTest: !overlay,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = material.name;
      mesh.frustumCulled = false;
      mesh.position.z = options.z;
      if (overlay) {
        mesh.renderOrder = TUNING.overlayOrder;
        toOverlay(mesh);
      }
      this.materials.push(material);
      this.object.add(mesh);
    }
    this.object.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** Adds one slice. `mid` and `half` are its angles, `p0..p3` and `q0` mean what the shader says. */
  push(
    x: number,
    y: number,
    inner: number,
    outer: number,
    mid: number,
    half: number,
    kind: number,
    seed: number,
    p0 = 0,
    p1 = 0,
    p2 = 0,
    p3 = 0,
    q0 = 0,
  ): void {
    if (this.count >= this.options.capacity) return;
    const at = this.count++ * STRIDE;
    const { data } = this;
    data[at] = x;
    data[at + 1] = y;
    data[at + 2] = inner;
    data[at + 3] = outer;
    data[at + 4] = mid;
    data[at + 5] = half;
    data[at + 6] = kind;
    data[at + 7] = seed;
    data[at + 8] = p0;
    data[at + 9] = p1;
    data[at + 10] = p2;
    data[at + 11] = p3;
    data[at + 12] = q0;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.object.visible = this.count > 0;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * STRIDE);
    this.buffer.needsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}
