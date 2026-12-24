import type { IUniform } from 'three';
import type { RenderContext } from '../core/types';

/**
 * The renderer's context for a scene that is seen at any level. The shared relativity shader works with the share of
 * light speed, which ends near level 6. Shaders made with this context work with the boost instead, and are the same
 * otherwise, so at level 0 the flight's own sky comes out as the flight draws it.
 */
export function levelContext(ctx: RenderContext): {
  ctx: RenderContext;
  boost: IUniform<number>;
  /** The boost that directions are seen with, which is less where the canopy magnifies. */
  seen: IUniform<number>;
} {
  const boost = { value: 1 };
  const seen = { value: 1 };
  return {
    boost,
    seen,
    ctx: {
      ...ctx,
      shared: { ...ctx.shared, uRelBoost: boost, uRelSeen: seen } as RenderContext['shared'],
      glsl: (source) => `#define REL_BOOST\n${ctx.glsl(source)}`,
    },
  };
}
