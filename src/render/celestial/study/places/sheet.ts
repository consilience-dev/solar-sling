import {
  Color,
  CustomBlending,
  GLSL3,
  type IUniform,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three';
import noise from '../noise.glsl?raw';
import starShared from '../star-shared.glsl?raw';
import volume from '../volume.glsl?raw';

export const value = <T>(v: T): IUniform<T> => ({ value: v });
export const color = (r: number, g: number, b: number) => new Color(r, g, b);
export const v3 = (a: readonly [number, number, number]) => new Vector3(...a);

/** Puts the shared noise into a shader. */
export const withNoise = (frag: string): string =>
  frag
    .replace('#include <study_noise>', noise)
    .replace('#include <study_volume>', volume)
    .replace('#include <star_shared>', starShared);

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
      'uniform vec4 uBox; out vec2 vAt; void main() { vAt = mix(uBox.xy, uBox.zw, 0.5 * position.xy + 0.5); gl_Position = vec4(vAt, 0.99999, 1.0); }',
    fragmentShader: withNoise(frag),
    uniforms: {
      ...{ uUnproject: value(new Matrix4()), uPixel: value(0.001) },
      // The part of the picture it covers: left, bottom, right, top.
      uBox: value(new Vector4(-1, -1, 1, 1)),
      ...own,
    },
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -690;
  return { mesh, material };
}

/** An unseen ball that hides what is behind a body drawn on a sheet. */
export function blockOf(radius: number): Mesh {
  const mesh = new Mesh(
    new SphereGeometry(radius, 160, 80),
    new MeshBasicMaterial({ colorWrite: false, transparent: true }),
  );
  mesh.renderOrder = -680;
  return mesh;
}

/** Compiles it again with other numbers. */
export function setDefines(material: ShaderMaterial, to: Record<string, number | string>): void {
  material.defines = { ...to };
  material.needsUpdate = true;
}

/** For `Shown.without`: leaves an object out, or a part of a shader. */
export const hiding = (o: Object3D) => () => {
  o.visible = false;
  return () => {
    o.visible = true;
  };
};
export const defining = (material: ShaderMaterial, name: string) => () => {
  const before = { ...material.defines } as Record<string, number | string>;
  setDefines(material, { ...before, [name]: 1 });
  return () => setDefines(material, before);
};
