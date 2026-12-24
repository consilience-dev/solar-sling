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
export function showPictureSign(game: Pick<PreparingRenderer, 'drawn'>): void {
  const line = document.createElement('output');
  line.style.cssText =
    'position:fixed;left:50%;bottom:2px;transform:translateX(-50%);z-index:20;white-space:nowrap;pointer-events:none;' +
    'padding:1px 8px;border-radius:8px;background:#0008;color:#fffc;font:12px/1.3 system-ui,sans-serif';
  document.body.append(line);
  // Its own count: the game's clock stands still in a pause and passes over the longest frames.
  let frames = 0;
  let since = performance.now();
  const count = (now: number) => {
    frames++;
    if (now - since >= TUNING.everyMs) {
      line.textContent = pictureWords(game.drawn(), (1000 * frames) / (now - since));
      frames = 0;
      since = now;
    }
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
}
