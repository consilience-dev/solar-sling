import { PALETTES } from '../../../core/palettes';
import type { ShotContext } from '../../../shots/types';
import { PostChain } from '../../chain';
import { defaultPostParams } from '../../params';
import { setPainterly } from '..';
import type { FilterScene } from './scenes';

export interface Look {
  /** Painterly strength. */
  painterly?: number;
  pixel?: boolean;
}

/** One frame through the real post chain, with the region's palette as the views set it. */
export function drawFrame({ ctx, width, height }: ShotContext, view: FilterScene, look: Look): void {
  ctx.quality.painterly = look.painterly !== undefined;
  ctx.quality.pixelMode = look.pixel ?? false;
  setPainterly(look.painterly ?? 1);
  const chain = new PostChain(ctx);
  chain.setSize(width, height, width, height);
  const params = defaultPostParams();
  params.lift.copy(PALETTES[view.palette][0]!);
  chain.render(view.scene, view.camera, params, 0);
  chain.dispose();
}
