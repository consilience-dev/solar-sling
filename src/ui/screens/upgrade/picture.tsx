import { useLayoutEffect, useRef } from 'preact/hooks';
import { makeRng } from '@/core';
import { BOX, darken, lighten, paintObject } from '../../paint/object';
import { objectFor, swatchOf } from './objects';

const TUNING = {
  /** The picture is wider than the object, in units of the object's box. */
  width: 108,
  height: 68,
  /** Canvas pixels per unit. */
  scale: 5,
  strokes: 46,
  seed: 5,
};

/** The object on a patch of wet paint, the way the diner's menus are illustrated. */
export function OfferPicture({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height, scale } = TUNING;
  useLayoutEffect(() => {
    const pieces = objectFor(id);
    const ctx = ref.current?.getContext('2d');
    if (!ctx || !pieces) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const color = swatchOf(id);
    const rng = makeRng(TUNING.seed + id.length);
    ctx.lineCap = 'round';
    // Broad strokes, edge to edge, that leave ragged ends.
    for (let i = 0; i < TUNING.strokes; i++) {
      const y = rng.range(9, height - 9);
      const inset = 7 + 9 * (Math.abs(y - height / 2) / (height / 2)) ** 3;
      const pick = rng.float();
      ctx.strokeStyle = pick < 0.55 ? color : pick < 0.8 ? lighten(color, 0.22) : darken(color);
      ctx.globalAlpha = i < TUNING.strokes / 2 ? 1 : 0.5;
      ctx.lineWidth = i < TUNING.strokes / 2 ? rng.range(6, 10) : rng.range(0.8, 3);
      ctx.beginPath();
      ctx.moveTo(inset + rng.range(-3, 6), y + rng.range(0, 3));
      ctx.quadraticCurveTo(width / 2, y - rng.range(0, 6), width - inset - rng.range(-3, 6), y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#1b0d26';
    ctx.beginPath();
    ctx.ellipse(width / 2 + 3, height - 6, 25, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate((width - BOX) / 2, (height - BOX) / 2);
    paintObject(ctx, pieces);
  }, [id, width, height, scale]);
  return <canvas ref={ref} class="offer-picture" width={width * scale} height={height * scale} />;
}
