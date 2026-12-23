import { type Color, GLSL3, type IUniform, ShaderMaterial, Vector4 } from 'three';
import type { RenderContext } from '../../core/types';
import burstPath from './glsl/burst-path.glsl?raw';
import rockFrag from './glsl/rock.frag.glsl?raw';
import rockVert from './glsl/rock.vert.glsl?raw';
import { LIGHT_CHUNK, type LightRig } from './lights';

export function rockMaterial(
  ctx: RenderContext,
  rig: LightRig,
  tint: Color,
  opts: { rock?: Vector4; smooth?: number; burst?: Record<string, IUniform> } = {},
): ShaderMaterial {
  ctx.registerChunk(...LIGHT_CHUNK);
  ctx.registerChunk('burst-path', burstPath);
  return new ShaderMaterial({
    glslVersion: GLSL3,
    uniforms: {
      ...ctx.shared,
      ...rig.uniforms,
      uTint: { value: tint },
      uRock: { value: opts.rock ?? new Vector4(0, 1, 0, 0) },
      ...opts.burst,
    },
    defines: { SMOOTH: opts.smooth ?? 0.3, ...(opts.burst ? { BURST: '' } : {}) },
    vertexShader: ctx.glsl(rockVert),
    fragmentShader: ctx.glsl(rockFrag),
  });
}
