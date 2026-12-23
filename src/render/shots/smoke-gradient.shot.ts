import {
  BufferGeometry,
  Camera,
  Float32BufferAttribute,
  GLSL3,
  Mesh,
  RawShaderMaterial,
  Vector2,
} from 'three';
import { resolveIncludes } from '../core/glsl';
import hash from './hash.glsl?raw';
import fragment from './smoke-gradient.glsl?raw';
import type { ShotDef } from './types';

/** Proves the whole path: GLSL includes, compile, draw, capture, metrics. */
const shot: ShotDef = {
  id: 'smoke-gradient',
  expect: { minLuma: 0.05, maxLuma: 0.6, minCoverage: 0.95, maxClipped: 0.01 },
  setup({ renderer, width, height }) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    const material = new RawShaderMaterial({
      glslVersion: GLSL3,
      uniforms: { uResolution: { value: new Vector2(width, height) } },
      vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position, 1.0); }',
      fragmentShader: resolveIncludes(fragment, { hash }),
      depthTest: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    renderer.render(mesh, new Camera());
  },
};
export default shot;
