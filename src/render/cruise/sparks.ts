import {
  type Color,
  GLSL3,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { RenderContext } from '../core/types';
import sparkFrag from './glsl/spark.frag.glsl?raw';
import sparkVert from './glsl/spark.vert.glsl?raw';
import { Instances } from './marks';

/** Kinds in spark.frag.glsl. */
export const Spark = { Glow: 0, Streak: 1, Wisp: 2, Bloom: 3, Ring: 4 } as const;

const CAPACITY = 640;

/** Immediate-mode lights in the HDR scene: `begin`, `add` any number, `end`. One draw call. */
export class Sparks {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly items: Instances;
  private readonly heading = { value: new Vector3(0, 0, -1) };

  constructor(ctx: RenderContext) {
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.getAttribute('position'));
    this.items = new Instances(geometry, CAPACITY, { iPlace: 4, iStretch: 4, iColor: 4, iMore: 2 });
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: sparkVert,
        fragmentShader: ctx.glsl(sparkFrag),
        uniforms: { uTime: ctx.shared.uTime, uHeading: this.heading },
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: 2,
      }),
    );
    this.object.name = 'cruise-sparks';
    this.object.frustumCulled = false;
    this.object.renderOrder = 60;
  }

  begin(heading: Vector3): void {
    this.heading.value.copy(heading);
    this.items.count = 0;
  }
  end(): void {
    this.items.upload();
  }

  /** `sx, sy, sz` is the half length of a streak as a vector. `cover` 0 adds light, 1 hides. */
  add(
    kind: number,
    x: number,
    y: number,
    z: number,
    size: number,
    color: Color,
    gain: number,
    age = 0,
    seed = 0,
    sx = 0,
    sy = 0,
    sz = 0,
    cover = 0,
  ): void {
    if (gain <= 0 || size <= 0) return;
    const i = this.items.next();
    if (i < 0) return;
    this.items.array(0).set([x, y, z, size], i * 4);
    this.items.array(1).set([sx, sy, sz, kind], i * 4);
    this.items.array(2).set([color.r * gain, color.g * gain, color.b * gain, cover], i * 4);
    this.items.array(3).set([age, seed], i * 2);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
