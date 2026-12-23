import type { RenderContext, ShotContext } from '../core/types';
import { PostChain } from '../post/chain';
import { defaultPostParams } from '../post/params';

/** The real post chain with Transit defaults, one fresh chain per call so shots cannot leak state. */
export function createPresent(
  ctx: RenderContext,
  width: number,
  height: number,
): ShotContext['present'] {
  return (scene, camera, opts = {}) => {
    ctx.quality.painterly = opts.painterly ?? false;
    ctx.quality.pixelMode = opts.pixelMode ?? false;
    const chain = new PostChain(ctx);
    chain.setSize(width, height, width, height);
    const params = defaultPostParams();
    params.exposure = opts.exposure ?? params.exposure;
    params.bloom = opts.bloom ?? params.bloom;
    chain.render(scene, camera, params, 0);
    chain.dispose();
  };
}
