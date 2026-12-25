import type { IUniform, PerspectiveCamera } from 'three';
import { GLSL3, Mesh, NoBlending, PlaneGeometry, ShaderMaterial } from 'three';
import noise from './noise.glsl?raw';

/** A sheet over the whole picture, behind all that is solid, that draws the sky for each pixel. */
export function sheet(
  frag: string,
  camera: PerspectiveCamera,
  own: Record<string, IUniform>,
): Mesh {
  const turned = camera.matrixWorld.clone().setPosition(0, 0, 0);
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      ...{ glslVersion: GLSL3, depthWrite: false, transparent: true, blending: NoBlending },
      vertexShader:
        'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: frag.replace('#include <study_noise>', noise),
      uniforms: { uUnproject: { value: turned.multiply(camera.projectionMatrixInverse) }, ...own },
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -600;
  return mesh;
}
