/**
 * A painted sky in one colour family: marbled ribbons laid down in visible brush strokes, a few crisp
 * stars, and cratered worlds with a hard night side. Painted once, for screens that stand still.
 */
import type { PaletteId, Rng } from '@/contracts';
import { makeRng } from '@/core';
import { PALETTES } from '../screens/codex/brush';
import { darken, lighten } from './object';

const TUNING = {
  strokes: 2600,
  steps: 9,
  step: 9,
  strokeWidth: [2.5, 15] as const,
  strokeAlpha: 0.62,
  /** Length of the ribbons of colour, in canvas units. */
  marble: 210,
  contours: 46,
  stars: 260,
  glints: 7,
  craters: 13,
  dabs: 60,
  rocks: 16,
};
const TAU = Math.PI * 2;
const W = 960;
const H = 540;

export { H as SKY_H, W as SKY_W };

/** A smooth, folded field from -1 to 1. Strokes follow its level lines, colours follow its height. */
function fieldOf(rng: Rng) {
  const [a, b, c, d] = [rng.range(0, 9), rng.range(0, 9), rng.range(0, 9), rng.range(0, 9)];
  const m = TUNING.marble;
  return (x: number, y: number): number => {
    const u = x / m + 0.9 * Math.sin(y / (m * 0.8) + a) + 0.35 * Math.sin(x / (m * 0.33) + b);
    const v = y / (m * 0.62) + 0.8 * Math.sin(x / (m * 0.9) + c);
    return 0.62 * Math.sin(u * 1.5 + v * 1.7 + d) + 0.38 * Math.sin(v * 2.3 - u * 0.8 + b);
  };
}

function strokeAlong(
  ctx: CanvasRenderingContext2D,
  field: (x: number, y: number) => number,
  x: number,
  y: number,
  steps: number,
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < steps; i++) {
    const gx = field(x + 2, y) - field(x - 2, y);
    const gy = field(x, y + 2) - field(x, y - 2);
    const size = Math.hypot(gx, gy) || 1;
    x += (-gy / size) * TUNING.step;
    y += (gx / size) * TUNING.step;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** A cratered world with a hard night side, lit from the upper right. */
export function paintWorld(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  x: number,
  y: number,
  r: number,
  [base, crater, rim]: readonly [string, string, string],
) {
  const disc = (dx: number, dy: number, size: number) => {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, size, 0, TAU);
  };
  ctx.save();
  ctx.fillStyle = darken(darken(darken(base)));
  disc(0, 0, r);
  ctx.fill();
  ctx.clip();
  // The day side, in flat steps of light from the upper right.
  for (const [shift, color] of [
    [0.24, darken(base)],
    [0.46, base],
  ] as const) {
    ctx.fillStyle = color;
    disc(r * shift * 0.75, -r * shift * 0.65, r);
    ctx.fill();
  }
  // Dry strokes that wrap round the ball.
  for (let i = 0; i < 40; i++) {
    const lift = rng.range(-1, 1);
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = i % 2 ? crater : rim;
    ctx.lineWidth = r * rng.range(0.01, 0.05);
    ctx.beginPath();
    ctx.ellipse(x, y + lift * r, r * 1.05, r * 0.22, -0.35, rng.range(0, 2), rng.range(2.2, 3.6));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < TUNING.craters; i++) {
    const angle = rng.float() * TAU;
    const away = Math.sqrt(rng.float()) * 0.86;
    const size = r * rng.range(0.05, 0.17) * (1.1 - away * 0.5);
    const [cx, cy] = [x + Math.cos(angle) * away * r, y + Math.sin(angle) * away * r];
    const squash = 1 - away * 0.45;
    const dent = (dx: number, dy: number, k: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(cx + dx * size, cy + dy * size, size * k, size * k * squash, angle, 0, TAU);
      ctx.fill();
    };
    ctx.globalAlpha = 0.75;
    dent(-0.14, 0.14, 1.08, lighten(base, 0.25));
    dent(0, 0, 1, crater);
    dent(-0.16, 0.16, 0.74, darken(base));
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = rim;
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(x, y, r, -1.55, 0.5);
  ctx.stroke();
  ctx.restore();
}

function rock(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  x: number,
  y: number,
  r: number,
  color: string,
) {
  const points = Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * TAU;
    const d = r * rng.range(0.72, 1.1);
    return [x + Math.cos(angle) * d, y + Math.sin(angle) * d * 0.8] as const;
  });
  const shape = (dx: number, dy: number, k: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (const [px, py] of points) ctx.lineTo(x + (px - x) * k + dx, y + (py - y) * k + dy);
    ctx.fill();
  };
  shape(0, 0, 1, darken(darken(color)));
  shape(r * 0.1, -r * 0.1, 0.82, color);
  shape(r * 0.24, -r * 0.24, 0.45, lighten(color, 0.35));
}

function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const d = i % 2 ? r * 0.13 : r;
    ctx.lineTo(x + Math.cos((i * TAU) / 8) * d, y + Math.sin((i * TAU) / 8) * d);
  }
  ctx.fill();
}

/** Worlds are painted in a colour that stands against the sky, never in the same family. */
const WORLDS: Record<PaletteId, readonly [string, string, string]> = {
  crimson: ['#d98a4a', '#7a2f3a', '#ffe0a8'],
  indigo: ['#e08a52', '#7a3550', '#ffd9a8'],
  emerald: ['#c9a04e', '#6e4a2c', '#fff0b8'],
  amber: ['#4b7fb0', '#233a6e', '#d2f0ff'],
  violet: ['#e0925a', '#83365a', '#ffe0b0'],
  teal: ['#e08360', '#86364e', '#ffd8b8'],
  rose: ['#5a78c0', '#2c2f72', '#cfe6ff'],
  abyss: ['#b5763a', '#54283a', '#ffdf9a'],
};

type Stops = readonly [deep: string, shadow: string, mid: string, bright: string, accent: string];
/** Space is never brown or black: these skies get indigo and violet where the shared palette is too dark. */
const REPAINTED: Partial<Record<PaletteId, Stops>> = {
  amber: ['#1b1145', '#54264f', '#d9861b', '#ffc65c', '#9fd8ff'],
  abyss: ['#130b3d', '#291766', '#4a34a8', '#7d62de', '#ffb552'],
};
const stopsOf = (palette: PaletteId): Stops => REPAINTED[palette] ?? PALETTES[palette];

/** The brushed clouds and the stars, over the rectangle from 0, 0 to `SKY_W`, `SKY_H`. */
export function paintClouds(ctx: CanvasRenderingContext2D, palette: PaletteId, rng: Rng): void {
  const [deep, shadow, mid, bright, accent] = stopsOf(palette);
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const field = fieldOf(rng);
  const [thin, wide] = TUNING.strokeWidth;
  for (let i = 0; i < TUNING.strokes; i++) {
    const t = i / TUNING.strokes;
    const [x, y] = [rng.range(-60, W + 20), rng.range(-40, H + 40)];
    const height = field(x, y) + rng.range(-0.16, 0.16);
    ctx.strokeStyle =
      height > 0.86
        ? accent
        : height > 0.62
          ? bright
          : height > 0.16
            ? mid
            : height > -0.4
              ? shadow
              : deep;
    ctx.globalAlpha = TUNING.strokeAlpha * (height > 0.62 ? 0.7 : 1);
    ctx.lineWidth = wide - (wide - thin) * t ** 0.6;
    strokeAlong(ctx, field, x, y, TUNING.steps);
  }
  // Thin contour lines over the ribbons, light on dark and dark on light.
  for (let i = 0; i < TUNING.contours; i++) {
    const [x, y] = [rng.range(0, W), rng.range(0, H)];
    ctx.strokeStyle = field(x, y) > 0.2 ? shadow : bright;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = rng.range(0.8, 2);
    strokeAlong(ctx, field, x, y, TUNING.steps * 3);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < TUNING.stars; i++) {
    ctx.fillStyle = rng.float() < 0.25 ? accent : '#fff6e6';
    ctx.beginPath();
    ctx.arc(rng.range(0, W), rng.range(0, H), 0.5 + 1.3 * rng.float() ** 5, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < TUNING.glints; i++)
    glint(ctx, rng.range(0, W), rng.range(0, H), rng.range(5, 12), i % 3 ? '#fff6e6' : accent);
}

/** Paints the sky and its worlds over the whole canvas. The same seed gives the same sky. */
export function paintSky(canvas: HTMLCanvasElement, palette: PaletteId, seed: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rng = makeRng(seed);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  paintClouds(ctx, palette, rng);
  const [, shadow, mid, , accent] = stopsOf(palette);
  const colors = WORLDS[palette];
  // One big world low in a corner and a small one high across from it. Every system swaps or shifts them.
  const isLeft = rng.float() < 0.5;
  const side = (x: number) => (isLeft ? x : W - x);
  paintWorld(ctx, rng, side(rng.range(0, 60)), H - rng.range(-20, 50), rng.range(140, 200), colors);
  const moon = rng.range(40, 72);
  paintWorld(ctx, rng, side(W - rng.range(40, 80)), rng.range(50, 150), moon, [
    mid,
    shadow,
    accent,
  ]);
  for (let i = 0; i < TUNING.rocks; i++) {
    const t = i / TUNING.rocks;
    const x = side(250 + t * (W - 220) + rng.range(-24, 24));
    const y = H - 20 - t * t * 130 + rng.range(-26, 26);
    rock(ctx, rng, x, y, rng.range(3, 6) + 13 * rng.float() ** 3, darken(colors[0]));
  }
}
