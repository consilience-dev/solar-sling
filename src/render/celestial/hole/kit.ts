import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  FloatType,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  NearestFilter,
  type PerspectiveCamera,
  RedFormat,
  RGBAFormat,
  Vector2,
  Vector3,
  type Vector4,
  type WebGLRenderer,
} from 'three';
import type { RenderContext } from '../../core/types';
import studyNoise from '../study/noise.glsl?raw';
import cross from './glsl/cross.glsl?raw';
import gas from './glsl/gas.glsl?raw';
import jet from './glsl/jet.glsl?raw';
import pathsGlsl from './glsl/paths.glsl?raw';
import { makePaths, PATHS, type Paths } from './paths';

/** What one hole and two holes share. */

export const value = <T>(v: T): IUniform<T> => ({ value: v });

let kept: Paths | null = null;
/** They are the same for every hole there is. */
export const thePaths = () => {
  kept ??= makePaths();
  return kept;
};

export function curvesTexture(renderer: WebGLRenderer): DataTexture {
  const { curves } = thePaths();
  const isFine = renderer.extensions.has('OES_texture_float_linear');
  const data = isFine ? curves : Uint16Array.from(curves, (v) => DataUtils.toHalfFloat(v));
  const type = isFine ? FloatType : HalfFloatType;
  const texture = new DataTexture(data, PATHS.columns, 2 * PATHS.rows, RedFormat, type);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Lines of numbers for where eyes stand: `eyeRow`. */
export function rowsTexture(data: Float32Array, lines = 1): DataTexture {
  const texture = new DataTexture(data, 2 * PATHS.rows, lines, RGBAFormat, FloatType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

export function registerChunks(ctx: RenderContext): void {
  const chunks: Record<string, string> = {
    ...{ study_noise: studyNoise, hole_paths: pathsGlsl, hole_gas: gas, hole_jet: jet },
    hole_cross: cross,
  };
  for (const [name, source] of Object.entries(chunks)) ctx.registerChunk(name, source);
}

const seen = new Vector3();

/**
 * Only the part of the picture within `wide` of a place is drawn. From near by that is all of it. Writes its middle and
 * half size in clip space, and says whether any of it is in the picture.
 */
export function fitFrame(
  camera: PerspectiveCamera,
  position: Vector3,
  wide: number,
  frame: Vector4,
): boolean {
  frame.set(0, 0, 1, 1);
  seen.copy(position).applyMatrix4(camera.matrixWorldInverse);
  const behindEye = seen.z >= 0;
  const off = Math.atan2(Math.hypot(seen.x, seen.y), Math.abs(seen.z));
  if (behindEye || off + wide > 1.3) return !(behindEye && Math.PI - off - wide > Math.PI / 2);
  const half = Math.tan((camera.fov * Math.PI) / 360);
  // Never less than the cone covers, wherever in the picture it is.
  const size = Math.tan(off + wide) - Math.tan(off);
  const [x, y] = [seen.x / -seen.z, seen.y / -seen.z];
  const low = new Vector2(x - size, y - size).divide(new Vector2(half * camera.aspect, half));
  const high = new Vector2(x + size, y + size).divide(new Vector2(half * camera.aspect, half));
  low.clampScalar(-1, 1);
  high.clampScalar(-1, 1);
  frame.set((low.x + high.x) / 2, (low.y + high.y) / 2, (high.x - low.x) / 2, (high.y - low.y) / 2);
  return high.x > low.x && high.y > low.y;
}
