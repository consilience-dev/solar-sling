/**
 * Paints small solid objects: flat shapes with an ink line, a hard shadow at the lower right, a hard
 * light at the upper left and a little brush texture. A drawing is a list of pieces in a 60 by 60 box.
 */
import { makeRng } from '@/core';

export const BOX = 60;

const TUNING = {
  ink: '#1b0d26',
  /** Red, green and blue that the light is mixed towards, and how much. */
  light: [255, 243, 214] as const,
  lightMix: 0.5,
  /** What is left of red, green and blue in the shadow: warm colours turn red, cool ones violet. */
  shade: [0.8, 0.53, 0.7] as const,
  bristle: '#3a1040',
  /** Width of the ink line, and how far the light and the shadow reach in from the edge. */
  line: 2.3,
  lit: 1.5,
  shadow: 3.4,
  bristles: 14,
  bristleAlpha: 0.17,
  seed: 77,
};

export interface Look {
  /** Draws the path as a round tube this wide instead of filling it. */
  tube?: number;
  /** One plain colour: no ink line, light or shadow. For labels, eyes, flames and shine. */
  flat?: boolean;
  /** How far the light and the shadow reach in, as a share of the usual. Small parts want less. */
  depth?: number;
}
export type Piece = readonly [path: string, color: string, look?: Look];

/** Path data for an ellipse. */
export const oval = (x: number, y: number, rx: number, ry = rx): string =>
  `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;

/** Path data for a box with round corners. */
export const box = (x: number, y: number, w: number, h: number, r = 2): string =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}` +
  `h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** Changes red, green and blue of a `#rrggbb` colour. The result can be changed again. */
function change(color: string, to: (value: number, channel: 0 | 1 | 2) => number): string {
  const part = (i: 0 | 1 | 2) =>
    Math.round(to(Number.parseInt(color.slice(1 + i * 2, 3 + i * 2), 16), i))
      .toString(16)
      .padStart(2, '0');
  return `#${part(0)}${part(1)}${part(2)}`;
}
export const lighten = (color: string, t = TUNING.lightMix): string =>
  change(color, (value, i) => value + (TUNING.light[i] - value) * t);
export const darken = (color: string): string =>
  change(color, (value, i) => value * TUNING.shade[i]);

const moved = (path: Path2D, by: number): Path2D => {
  const copy = new Path2D();
  copy.addPath(path, { e: by, f: by * 1.15 });
  return copy;
};

function paintTube(ctx: CanvasRenderingContext2D, path: Path2D, color: string, width: number) {
  const line = (style: string, w: number, by: number) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    ctx.stroke(moved(path, by));
  };
  line(TUNING.ink, width + TUNING.line * 2, 0);
  line(darken(color), width, 0);
  line(color, width * 0.7, -width * 0.1);
  line(lighten(color), width * 0.2, -width * 0.18);
}

function paintSolid(ctx: CanvasRenderingContext2D, path: Path2D, color: string, depth: number) {
  ctx.strokeStyle = TUNING.ink;
  ctx.lineWidth = TUNING.line * 2;
  ctx.stroke(path);
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = darken(color);
  ctx.fillRect(-BOX, -BOX, BOX * 3, BOX * 3);
  ctx.save();
  ctx.clip(moved(path, -TUNING.shadow * depth));
  ctx.fillStyle = lighten(color);
  ctx.fillRect(-BOX, -BOX, BOX * 3, BOX * 3);
  ctx.fillStyle = color;
  ctx.fill(moved(path, TUNING.lit * depth));
  ctx.restore();
  // The bristles of a dry brush, always in the same places.
  const rng = makeRng(TUNING.seed);
  ctx.globalAlpha = TUNING.bristleAlpha;
  for (let i = 0; i < TUNING.bristles; i++) {
    const x = rng.range(-5, BOX);
    const y = rng.range(0, BOX + 5);
    ctx.strokeStyle = i % 2 ? '#ffffff' : TUNING.bristle;
    ctx.lineWidth = rng.range(0.5, 1.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 9, y - 9, x + rng.range(14, 26), y - rng.range(9, 15));
    ctx.stroke();
  }
  ctx.restore();
}

/** Paints the pieces in order, in units of the 60 by 60 box. */
export function paintObject(ctx: CanvasRenderingContext2D, pieces: readonly Piece[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [d, color, look = {}] of pieces) {
    const path = new Path2D(d);
    if (look.flat) {
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = look.tube ?? 0;
      if (look.tube) ctx.stroke(path);
      else ctx.fill(path);
    } else if (look.tube) paintTube(ctx, path, color, look.tube);
    else paintSolid(ctx, path, color, look.depth ?? 1);
  }
  ctx.restore();
}
