import { Vector2, Vector3, type WebGLRenderer } from 'three';
import type { QualitySettings } from '@/contracts';
import { installRelativityLUTs } from '../relativity/uniforms';
import { BakeQueue } from './bakeQueue';
import { makeBlueNoiseTexture } from './blueNoise';
import { resolveIncludes } from './glsl';
import type { RenderContext, SharedUniforms } from './types';

/** Every `src/render/shaders/<name>.glsl` is available as `#include <name>` without registration. */
const FILES = import.meta.glob<string>('../shaders/*.glsl', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export function builtinChunks(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(FILES).map(([path, src]) => [path.replace(/^.*\/|\.glsl$/g, ''), src]),
  );
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uResolution: { value: new Vector2(1, 1) },
    uRelBetaDir: { value: new Vector3(0, 0, -1) },
    uRelBeta: { value: 0 },
    uRelGamma: { value: 1 },
    uRelBeam: { value: 0.6 },
    uRelEye: { value: 1 },
    uRelCamPos: { value: new Vector3() },
    uBlackbodyLUT: { value: null },
    uSpectrumLUT: { value: null },
    uBlueNoise: { value: null },
    uCover: { value: null },
  };
}

/**
 * Complete context with every lookup texture filled in. The textures keep their data on the CPU,
 * so three.js uploads them again by itself after a lost GPU context.
 */
export function createRenderContext(
  renderer: WebGLRenderer,
  quality: QualitySettings,
): RenderContext {
  const chunks = builtinChunks();
  const shared = createSharedUniforms();
  shared.uBlueNoise.value = makeBlueNoiseTexture();
  installRelativityLUTs(shared);
  return {
    renderer,
    quality,
    shared,
    bakes: new BakeQueue(renderer),
    glsl: (source) => resolveIncludes(source, chunks),
    registerChunk(name, source) {
      const known = chunks[name];
      if (known !== undefined && known !== source) {
        throw new Error(`GLSL chunk <${name}> is already registered with different source`);
      }
      chunks[name] = source;
    },
  };
}
