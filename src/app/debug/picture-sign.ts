import type { DrawnPicture, PreparingRenderer } from '@/render/core';

const TUNING = { everyMs: 500 };

const size = ({ width, height }: { width: number; height: number }) => `${width} × ${height}`;

/** How sharp the picture is, in words for somebody who does not know the settings behind it. */
export function pictureWords(
  { tier, isLowered, world, screen }: DrawnPicture,
  fps: number,
): string {
  const share = Math.round((100 * world.width * world.height) / (screen.width * screen.height));
  const quality = isLowered ? `${tier} (lowered to keep up)` : tier;
  return `Picture ${quality}: ${size(world)} of ${size(screen)} pixels, ${share}% · ${Math.round(fps)} fps`;
}

/** A small line at the foot of a page: which quality is really drawn, so that a player can tell us. */
export function showPictureSign(game: Pick<PreparingRenderer, 'drawn' | 'stats'>): void {
  const line = document.createElement('output');
  line.style.cssText =
    'position:fixed;left:50%;bottom:1px;transform:translateX(-50%);z-index:20;white-space:nowrap;' +
    'color:#fff;opacity:.55;font:11px/1.2 system-ui,sans-serif;text-shadow:0 0 3px #000;pointer-events:none';
  document.body.append(line);
  setInterval(() => {
    const { fps } = game.stats();
    // Nothing was drawn yet.
    if (fps > 0) line.textContent = pictureWords(game.drawn(), fps);
  }, TUNING.everyMs);
}
