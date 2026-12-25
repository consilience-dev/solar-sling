import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix3,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  WebGLCubeRenderTarget,
} from 'three';
import type { RenderContext } from '../../core/types';
import frag from './glsl/veil.frag.glsl?raw';

const TUNING = { size: 1024 };

/** Columns take (s, t, 1) on a cube face to a direction, in OpenGL's face order. */
const FACES = [
  [0, 0, -1, 0, -1, 0, 1, 0, 0],
  [0, 0, 1, 0, -1, 0, -1, 0, 0],
  [1, 0, 0, 0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1, 0, -1, 0],
  [1, 0, 0, 0, -1, 0, 0, 0, 1],
  [-1, 0, 0, 0, -1, 0, 0, 0, -1],
] as const;

/** One sky for all holes of a renderer. */
const kept = new WeakMap<RenderContext, WebGLCubeRenderTarget>();

/** The veil behind the stars of the study's sky, painted once: it is far too dear to work out for each frame. */
export function paintVeil(ctx: RenderContext, size = TUNING.size): WebGLCubeRenderTarget {
  const target = kept.get(ctx) ?? paint(ctx, size);
  kept.set(ctx, target);
  return target;
}

function paint(ctx: RenderContext, size: number): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(size, {
    ...{ format: RGBAFormat, type: HalfFloatType, depthBuffer: false },
    ...{ minFilter: LinearFilter, magFilter: LinearFilter },
  });
  const face = new Matrix3();
  const material = new ShaderMaterial({
    ...{ glslVersion: GLSL3, depthTest: false, depthWrite: false },
    vertexShader:
      'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: ctx.glsl(frag),
    uniforms: { uFace: { value: face } },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new OrthographicCamera();
  const { renderer } = ctx;
  const before = renderer.getRenderTarget();
  FACES.forEach((columns, i) => {
    face.fromArray([...columns]);
    renderer.setRenderTarget(target, i);
    renderer.render(quad, camera);
  });
  renderer.setRenderTarget(before);
  quad.geometry.dispose();
  material.dispose();
  return target;
}
