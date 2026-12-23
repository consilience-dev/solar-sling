import { GLSL3, type IUniform, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { RenderContext } from '../core/types';

/** A full-screen background quad for shots. `fragment` gets `vUv` and writes `outColor` in linear HDR. */
export function backgroundPlate(
  ctx: RenderContext,
  fragment: string,
  uniforms: Record<string, IUniform> = {},
): Mesh {
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { ...ctx.shared, ...uniforms },
    vertexShader:
      'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: ctx.glsl(`in vec2 vUv;\nout vec4 outColor;\n${fragment}`),
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}
