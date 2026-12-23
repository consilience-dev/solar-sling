import {
  GLSL3,
  type IUniform,
  Mesh,
  type Object3D,
  PlaneGeometry,
  ShaderMaterial,
  type Vector3,
} from 'three';
import type { BackdropSpec } from '@/contracts';
import { hashString } from '@/core/prng';
import { PALETTES } from '../core/palettes';
import type { RenderContext } from '../core/types';
import fallbackSky from './fallbackSky.glsl?raw';

/** Same shape as the painted backdrop in ./backdrop. */
export interface Backdrop {
  object: Object3D;
  update(cameraPos: Vector3, viewHeight: number, time: number): void;
  dispose(): void;
}
type BackdropModule = { createBackdrop?: (spec: BackdropSpec, ctx: RenderContext) => Backdrop };

// Found by pattern, so the painted backdrop and the real body shaders switch on when they are merged.
const painted = import.meta.glob<BackdropModule>('./backdrop/index.ts', { eager: true });
import.meta.glob('../bodies/*/index.ts', { eager: true });

export function createStageBackdrop(spec: BackdropSpec, ctx: RenderContext): Backdrop {
  const create = Object.values(painted)[0]?.createBackdrop;
  return create ? create(spec, ctx) : createFallbackBackdrop(spec, ctx);
}

const TUNING = { size: 2, seedRange: 1000 };

function createFallbackBackdrop(spec: BackdropSpec, ctx: RenderContext): Backdrop {
  const uniforms: Record<string, IUniform> = {
    ...ctx.shared,
    uStops: { value: PALETTES[spec.palette] },
    uAccent: { value: PALETTES[spec.accent ?? spec.palette] },
    uDensity: { value: spec.nebulaDensity },
    uSeed: { value: hashString(String(spec.seed)) % TUNING.seedRange },
    uHeight: { value: 1 },
  };
  const mesh = new Mesh(
    new PlaneGeometry(TUNING.size, TUNING.size),
    new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms,
      vertexShader: `out vec2 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xy;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: ctx.glsl(fallbackSky),
      depthWrite: false,
    }),
  );
  mesh.name = 'fallback-backdrop';
  mesh.frustumCulled = false;
  return {
    object: mesh,
    update(cameraPos, viewHeight) {
      mesh.position.x = cameraPos.x;
      mesh.position.y = cameraPos.y;
      mesh.scale.set(viewHeight * 2, viewHeight, 1);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
