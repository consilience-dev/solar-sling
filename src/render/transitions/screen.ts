import {
  BufferGeometry,
  CustomBlending,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  Mesh,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  SrcAlphaFactor,
} from 'three';
import vert from './glsl/screen.vert.glsl?raw';

/** The painted backdrop uses -1000 to -997. */
export const BEHIND = -996;
export const FLOOR = -995;
export const IN_FRONT = 10_000;

/** A screen-covering triangle that lives in a scene, drawn at a fixed place in its order. */
export class ScreenQuad<U extends Record<string, IUniform>> {
  readonly object: Mesh<BufferGeometry, RawShaderMaterial>;

  /** `order` places it: BEHIND is over the painted backdrop but under every body, IN_FRONT covers everything. */
  constructor(name: string, frag: string, uniforms: U, order: number) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.object = new Mesh(
      geometry,
      new RawShaderMaterial({
        name,
        glslVersion: GLSL3,
        vertexShader: vert,
        fragmentShader: frag,
        uniforms,
        // Opaque objects draw first, so a blended quad behind the bodies has to pass for one.
        transparent: order >= 0,
        blending: CustomBlending,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.object.name = name;
    this.object.frustumCulled = false;
    this.object.renderOrder = order;
  }

  get uniforms(): U {
    return this.object.material.uniforms as U;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
