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

/** Draws frames through one real post chain, with the region's palette as the views set it. */
export function openChain({ ctx, width, height }: ShotContext) {
  const chain = new PostChain(ctx);
  return {
    draw(view: FilterScene, look: Look): void {
      ctx.quality.painterly = look.painterly !== undefined;
      ctx.quality.pixelMode = look.pixel ?? false;
      setPainterly(look.painterly ?? 1);
      chain.setSize(width, height, width, height);
      const params = defaultPostParams();
      params.lift.copy(PALETTES[view.palette][0]!);
      chain.render(view.scene, view.camera, params, 0);
      setPainterly(1);
    },
    dispose: () => chain.dispose(),
  };
}

export function drawFrame(shot: ShotContext, view: FilterScene, look: Look): void {
  const chain = openChain(shot);
  chain.draw(view, look);
  chain.dispose();
}
