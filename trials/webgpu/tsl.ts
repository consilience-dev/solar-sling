import * as three from 'three/tsl';

/**
 * three's shader language, without its types. They cannot follow functions that are written as WGSL text, and would have
 * to be cast in nearly every line.
 */
// biome-ignore lint/suspicious/noExplicitAny: see above
export type Any = any;
const tsl = three as Any;
export const {
  atomicAdd,
  atomicStore,
  attribute,
  float,
  floatBitsToUint,
  Fn,
  globalId,
  If,
  instanceIndex,
  int,
  ivec3,
  mix,
  normalize,
  max,
  varying,
  positionWorld,
  positionView,
  output,
  normalWorld,
  normalView,
  cameraProjectionMatrix,
  positionGeometry,
  sampler,
  screenCoordinate,
  shadow,
  storage,
  texture,
  texture3D,
  textureLoad,
  textureStore,
  uint,
  uniform,
  uv,
  uvec3,
  varyingProperty,
  vec2,
  vec3,
  vec4,
  vertexIndex,
  wgsl,
  wgslFn,
} = tsl as Record<string, Any>;
