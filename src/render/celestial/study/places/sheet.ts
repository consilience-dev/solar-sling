import {
  Color,
  CustomBlending,
  GLSL3,
  type IUniform,
  Matrix4,
  Mesh,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import noise from '../noise.glsl?raw';
import volume from '../volume.glsl?raw';

export const value = <T>(v: T): IUniform<T> => ({ value: v });
export const color = (r: number, g: number, b: number) => new Color(r, g, b);
export const v3 = (a: readonly [number, number, number]) => new Vector3(...a);

/** Puts the shared noise into a shader. */
export const withNoise = (frag: string): string =>
  frag.replace('#include <study_noise>', noise).replace('#include <study_volume>', volume);

/**
 * A sheet over the whole picture that draws something far away for each pixel. The page fills in `uUnproject` and `uPixel`,
 * the width of a pixel as an angle, for whatever sheet is among the parts of a place.
 */
export function sheet(
  frag: string,
  own: Record<string, IUniform>,
  isWhole: boolean,
  defines: Record<string, number | string>,
) {
  const material = new ShaderMaterial({
    ...{ glslVersion: GLSL3, transparent: true, depthWrite: false },
    ...(isWhole
      ? { blending: NoBlending }
      : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
    defines: { ...defines },
    vertexShader:
      'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
    fragmentShader: withNoise(frag),
    uniforms: { uUnproject: value(new Matrix4()), uPixel: value(0.001), ...own },
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -690;
  return { mesh, material };
}

/** Compiles it again with other numbers. */
export function setDefines(material: ShaderMaterial, to: Record<string, number | string>): void {
  material.defines = { ...to };
  material.needsUpdate = true;
}
