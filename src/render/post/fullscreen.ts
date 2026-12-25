import {
  BufferGeometry,
  Camera,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  Mesh,
  NoBlending,
  RawShaderMaterial,
  type ShaderMaterialParameters,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { platformOf } from '../core/platform';

const VERTEX = `in vec3 position;
out vec2 vUv;
void main() {
  vUv = 0.5 * position.xy + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const HEADER = 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';

const camera = new Camera();

/** One screen-covering triangle with a fragment shader. The shader gets `in vec2 vUv` and declares its own output. */
export class FullscreenPass<U extends Record<string, IUniform>> {
  readonly material: RawShaderMaterial;
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;

  constructor(
    fragment: string,
    readonly uniforms: U,
    options: ShaderMaterialParameters = {},
  ) {
    this.geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: HEADER + fragment,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      ...options,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  /** Draws without clearing, so blended passes can accumulate. `null` is the canvas. `layer` is for a target with several. */
  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null, layer = 0): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target, layer);
    if (target && this.fills(target) && platformOf(renderer).hasTiles)
      renderer.clear(true, false, false);
    renderer.render(this.mesh, camera);
    renderer.autoClear = autoClear;
  }

  /** Nothing of what the target held stays, so a chip with tiles need not fetch it. To clear is how it is told. */
  private fills({ width, height, viewport, scissorTest }: WebGLRenderTarget): boolean {
    const isWhole = viewport.x === 0 && viewport.y === 0;
    const isAll = isWhole && viewport.z === width && viewport.w === height;
    return isAll && !scissorTest && this.material.blending === NoBlending;
  }

  dispose(): void {
    this.material.dispose();
    this.geometry.dispose();
  }
}
