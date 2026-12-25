import {
  AddEquation,
  CustomBlending,
  GLSL3,
  type IUniform,
  Matrix3,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  ZeroFactor,
} from 'three';
import type { RenderContext } from '../../core/types';

/** What is laid over the sky: its light is added, and its alpha is how much of the sky behind is hidden. */
export const OVER = {
  transparent: true,
  // At the far end of all depth: whatever is solid stands in front.
  depthTest: true,
  depthWrite: false,
  blending: CustomBlending,
  blendEquation: AddEquation,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;
/** The same behind the stars: it leaves the alpha of the picture alone, or it would hide the stars in front of it too. */
export const BEHIND_STARS = {
  ...OVER,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
} as const;

export function skyMesh(
  ctx: RenderContext,
  shaders: { vert: string; frag: string },
  uniforms: Record<string, IUniform>,
  defines: Record<string, string | number>,
  order: number,
  blending: typeof OVER | typeof BEHIND_STARS = OVER,
): Mesh<PlaneGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: ctx.glsl(shaders.vert),
    fragmentShader: ctx.glsl(shaders.frag),
    uniforms: { ...ctx.shared, ...uniforms },
    defines,
    ...blending,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return mesh;
}

/** Axes of something at `way`, seen from the ship: right, up and forward, turned by `tilt`. */
export function frameAt(way: Vector3, tilt: number, out = new Matrix3()): Matrix3 {
  const pole = new Vector3(0, 1, 0);
  if (Math.abs(way.y) > 0.95) pole.set(1, 0, 0);
  const right = new Vector3().crossVectors(way, pole).normalize().applyAxisAngle(way, tilt);
  const up = new Vector3().crossVectors(right, way);
  return out.set(right.x, up.x, way.x, right.y, up.y, way.y, right.z, up.z, way.z);
}
