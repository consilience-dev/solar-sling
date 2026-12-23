import { useLayoutEffect, useRef } from 'preact/hooks';
import { BOX, type Piece, paintObject } from './object';

const TUNING = {
  /** Canvas pixels along one side: sharp up to the largest size on a 4K screen. */
  pixels: 300,
};

interface PaintingProps {
  pieces: readonly Piece[] | undefined;
  class?: string;
  pixels?: number;
}

/** A painted object on a square canvas. Only decoration: the text next to it says what it is. */
export function Painting({ pieces, class: name, pixels = TUNING.pixels }: PaintingProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    // Tests have no 2D canvas.
    const ctx = ref.current?.getContext('2d');
    if (!ctx || !pieces) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixels, pixels);
    ctx.scale(pixels / BOX, pixels / BOX);
    paintObject(ctx, pieces);
  }, [pieces, pixels]);
  return <canvas ref={ref} class={name} width={pixels} height={pixels} />;
}
