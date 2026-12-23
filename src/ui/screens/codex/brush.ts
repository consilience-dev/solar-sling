/** Brushes for the codex pictures, on a 2D canvas. One picture is `W` by `H` units at any pixel size. */
import type { PaletteId, Rng } from '@/contracts';
import { makeRng } from '@/core';

export const W = 320;
export const H = 180;

const TUNING = {
  puffs: 46,
  stars: 150,
};
const TAU = Math.PI * 2;

/** Deep, shadow, mid, bright and accent, from the art bible §3. */
type Stops = readonly [string, string, string, string, string];
export const PALETTES: Record<PaletteId, Stops> = {
  crimson: ['#12040f', '#4a0f2e', '#b3234f', '#ff6a5c', '#ffd08a'],
  indigo: ['#06061a', '#1b1a5e', '#4a3fd1', '#8f8cff', '#ffc9a3'],
  emerald: ['#03120f', '#0b4a3c', '#18a57a', '#6ff2c0', '#ffe6a8'],
  amber: ['#120a03', '#5a3208', '#d9861b', '#ffc65c', '#9fd8ff'],
  violet: ['#0c0518', '#3b1466', '#8a3fd6', '#d98cff', '#ffb38a'],
  teal: ['#031018', '#0a3f5c', '#1596b8', '#6fe3f2', '#ff9fb8'],
  rose: ['#14060f', '#5c1846', '#d4479a', '#ff9ccb', '#a8f0ff'],
  abyss: ['#020207', '#0a0a1c', '#23234a', '#5a5a9c', '#ffcf6b'],
};

const alpha = (hex: string, a: number): string =>
  `${hex}${Math.round(Math.min(1, Math.max(0, a)) * 255)
    .toString(16)
    .padStart(2, '0')}`;

export class Brush {
  readonly rng: Rng;
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    seed: number,
  ) {
    this.rng = makeRng(seed);
  }

  /** Runs `draw` moved to a point, turned and squashed, then restores the canvas. */
  at(x: number, y: number, draw: () => void, turn = 0, squash = 1): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, squash);
    draw();
    ctx.restore();
  }

  /** Light added to what is there. */
  glow(x: number, y: number, r: number, color: string, strength = 1): void {
    const { ctx } = this;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, alpha(color, strength));
    g.addColorStop(0.25, alpha(color, strength * 0.42));
    g.addColorStop(0.6, alpha(color, strength * 0.1));
    g.addColorStop(1, alpha(color, 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  /** Painted clouds in a slanted ribbon, with stars from dust to a few bright glints. */
  sky(palette: PaletteId, options: { slant?: number; clouds?: number; stars?: number } = {}): void {
    const { ctx } = this;
    const { slant = -0.35, clouds = 1, stars = 1 } = options;
    const [deep, shadow, mid, bright, accent] = PALETTES[palette];
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, shadow);
    g.addColorStop(0.55, deep);
    g.addColorStop(1, shadow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < TUNING.puffs * clouds; i++) {
      const along = this.rng.range(-0.1, 1.1);
      const spread = (this.rng.float() + this.rng.float() - 1) * H * 0.7;
      const x = along * W;
      const y = H / 2 + (along - 0.5) * W * slant + spread;
      const inner = Math.max(0, 1 - Math.abs(spread) / (H * 0.5));
      const pick = this.rng.float();
      const color = pick < 0.6 ? mid : pick < 0.9 ? bright : accent;
      const r = this.rng.range(14, 62);
      this.at(
        x,
        y,
        () => {
          const puff = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          puff.addColorStop(0, alpha(color, 0.05 + 0.15 * inner));
          puff.addColorStop(1, alpha(color, 0));
          ctx.fillStyle = puff;
          ctx.fillRect(-r, -r, r * 2, r * 2);
        },
        slant + this.rng.range(-0.4, 0.4),
        this.rng.range(0.25, 0.6),
      );
    }
    ctx.restore();
    this.stars(TUNING.stars * stars);
  }

  stars(count: number, color = '#dfe8ff'): void {
    const { ctx } = this;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const size = this.rng.float();
      const x = this.rng.float() * W;
      const y = this.rng.float() * H;
      ctx.globalAlpha = 0.25 + 0.75 * size * size;
      ctx.fillStyle = this.rng.float() < 0.2 ? '#ffd9b0' : color;
      const r = 0.25 + 0.75 * size ** 8;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      if (size > 0.985) this.glint(x, y, 9, '#ffffff');
    }
    ctx.restore();
  }

  /** The four points of a bright star. */
  glint(x: number, y: number, r: number, color: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i * TAU) / 8;
      const d = i % 2 ? r * 0.07 : r;
      ctx.lineTo(x + Math.cos(angle) * d, y + Math.sin(angle) * d);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** A star: white core, coloured limb, prominences and a wide halo. */
  sun(x: number, y: number, r: number, color: string, rim: string, activity = 0.4): void {
    const { ctx } = this;
    this.glow(x, y, r * 3.6, rim, 0.75);
    this.glow(x, y, r * 1.8, color, 0.8);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (let i = 0; i < 6 * activity + 1; i++) {
      const angle = this.rng.float() * TAU;
      const size = r * this.rng.range(0.08, 0.2);
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = r * 0.035;
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * r, y + Math.sin(angle) * r, size, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.25, 0, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, color);
    g.addColorStop(1, rim);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.clip();
    // Convection cells and spots.
    for (let i = 0; i < 26; i++) {
      const a = this.rng.float() * TAU;
      const d = Math.sqrt(this.rng.float()) * r;
      ctx.globalAlpha = this.rng.range(0.05, 0.2);
      ctx.fillStyle = this.rng.float() < 0.35 + activity * 0.3 ? rim : '#ffffff';
      ctx.beginPath();
      ctx.ellipse(
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        r * this.rng.range(0.06, 0.24),
        r * this.rng.range(0.04, 0.12),
        this.rng.range(-0.5, 0.5),
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.restore();
  }

  /** A planet lit from `light` (radians), with bands, a night side and an air glow. */
  planet(
    x: number,
    y: number,
    r: number,
    [base, band, air]: readonly [string, string, string],
    light: number,
    ring?: string,
  ): void {
    const { ctx } = this;
    const tilt = this.rng.range(-0.4, 0.4);
    if (ring) this.saturnRing(x, y, r, ring, tilt, Math.PI, TAU);
    this.glow(x, y, r * 1.5, air, 0.35);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    ctx.fillStyle = base;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    this.at(
      x,
      y,
      () => {
        for (let i = 0; i < 7; i++) {
          ctx.globalAlpha = this.rng.range(0.25, 0.7);
          ctx.fillStyle = this.rng.float() < 0.7 ? band : '#ffffff';
          if (ctx.fillStyle === '#ffffff') ctx.globalAlpha *= 0.4;
          const y0 = this.rng.range(-r, r);
          ctx.beginPath();
          ctx.ellipse(
            this.rng.range(-r, r) * 0.4,
            y0,
            r * 1.4,
            r * this.rng.range(0.04, 0.14),
            0,
            0,
            TAU,
          );
          ctx.fill();
        }
      },
      tilt,
    );
    ctx.globalAlpha = 1;
    const lx = Math.cos(light) * r;
    const ly = Math.sin(light) * r;
    const shade = ctx.createRadialGradient(
      x + lx * 0.6,
      y + ly * 0.6,
      r * 0.5,
      x + lx * 0.3,
      y + ly * 0.3,
      r * 1.5,
    );
    shade.addColorStop(0, 'rgba(10,6,40,0)');
    shade.addColorStop(1, 'rgba(10,6,40,0.94)');
    ctx.fillStyle = shade;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = air;
    ctx.lineWidth = Math.max(0.6, r * 0.07);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, r, light - 1.2, light + 1.2);
    ctx.stroke();
    ctx.restore();
    if (ring) this.saturnRing(x, y, r, ring, tilt, 0, Math.PI);
  }

  private saturnRing(
    x: number,
    y: number,
    r: number,
    color: string,
    tilt: number,
    from: number,
    to: number,
  ) {
    const { ctx } = this;
    this.at(
      x,
      y,
      () => {
        for (const [size, width, a] of [
          [1.5, 0.12, 0.5],
          [1.72, 0.2, 0.85],
          [1.98, 0.12, 0.45],
        ] as const) {
          ctx.strokeStyle = alpha(color, a);
          ctx.lineWidth = r * width;
          ctx.beginPath();
          ctx.arc(0, 0, r * size, from, to);
          ctx.stroke();
        }
      },
      tilt,
      0.28,
    );
  }

  /** A thin orbit line, or the half of it that is behind or in front of its star. */
  orbit(
    x: number,
    y: number,
    rx: number,
    options: { squash?: number; turn?: number; color?: string; half?: 'far' | 'near' } = {},
  ): void {
    const { ctx } = this;
    const { squash = 0.36, turn = -0.12, color = '#bfe9ff', half } = options;
    ctx.save();
    ctx.strokeStyle = alpha(color, 0.38);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(
      x,
      y,
      rx,
      rx * squash,
      turn,
      half === 'far' ? Math.PI : 0,
      half === 'near' ? Math.PI : TAU,
    );
    ctx.stroke();
    ctx.restore();
  }

  /** Point on an orbit drawn with the same numbers. */
  on(
    x: number,
    y: number,
    rx: number,
    angle: number,
    squash = 0.36,
    turn = -0.12,
  ): [number, number] {
    const px = Math.cos(angle) * rx;
    const py = Math.sin(angle) * rx * squash;
    return [
      x + px * Math.cos(turn) - py * Math.sin(turn),
      y + px * Math.sin(turn) + py * Math.cos(turn),
    ];
  }

  /** Streaks of glowing gas or rubble around a centre, hot inside. `half` draws the far or near side. */
  disk(
    x: number,
    y: number,
    inner: number,
    outer: number,
    [hot, cool]: readonly [string, string],
    options: { squash?: number; turn?: number; half?: 'far' | 'near'; density?: number } = {},
  ): void {
    const { ctx } = this;
    const { squash = 0.3, turn = -0.15, half, density = 1 } = options;
    const from = half === 'near' ? 0 : half === 'far' ? Math.PI : 0;
    const to = half === 'near' ? Math.PI : TAU;
    this.at(
      x,
      y,
      () => {
        ctx.globalCompositeOperation = 'lighter';
        const lines = (outer - inner) * 1.6;
        for (let i = 0; i < lines; i++) {
          const t = i / lines;
          const r = inner + (outer - inner) * t;
          ctx.strokeStyle = alpha(t < 0.3 ? hot : cool, (0.5 - 0.38 * t) * density);
          ctx.lineWidth = this.rng.range(0.6, 2.4);
          const start = this.rng.range(from, to);
          ctx.beginPath();
          if (half) ctx.arc(0, 0, r, from, to);
          else ctx.arc(0, 0, r, start, start + this.rng.range(2, TAU));
          ctx.stroke();
        }
      },
      turn,
      squash,
    );
  }

  /** A black hole: shadow, photon ring, and a disk lensed over the top when it has one. */
  hole(x: number, y: number, r: number, disk?: readonly [string, string], turn = -0.15): void {
    const { ctx } = this;
    if (disk) {
      this.glow(x, y, r * 5, disk[1], 0.55);
      this.disk(x, y, r * 1.5, r * 3.6, disk, { turn, half: 'far', squash: 0.22 });
      // Light from the far side, bent up over the shadow and under it.
      this.disk(x, y, r * 1.12, r * 1.55, disk, { turn: 0, squash: 0.98 });
    } else {
      // Starlight bent into rings.
      this.glow(x, y, r * 3.2, '#8f8cff', 0.35);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < 70; i++) {
        const d = r * (1.25 + this.rng.float() ** 2 * 1.6);
        const a = this.rng.float() * TAU;
        ctx.strokeStyle = alpha(
          this.rng.float() < 0.3 ? '#ffd9b0' : '#cfe0ff',
          this.rng.range(0.25, 0.9),
        );
        ctx.lineWidth = this.rng.range(0.4, 1.1);
        ctx.beginPath();
        ctx.arc(x, y, d, a, a + this.rng.range(0.1, 0.75) * (r / d) * 1.4);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.fillStyle = '#020108';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff4dc';
    ctx.lineWidth = Math.max(0.8, r * 0.06);
    ctx.shadowColor = disk?.[1] ?? '#a9b8ff';
    ctx.shadowBlur = r * 0.8;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.06, 0, TAU);
    ctx.stroke();
    ctx.restore();
    if (disk) this.disk(x, y, r * 1.5, r * 3.6, disk, { turn, half: 'near', squash: 0.22 });
  }

  /** A cone of light in both or one direction. */
  beam(x: number, y: number, angle: number, length: number, width: number, color: string): void {
    const { ctx } = this;
    this.at(
      x,
      y,
      () => {
        ctx.globalCompositeOperation = 'lighter';
        for (const [w, a] of [
          [1, 0.28],
          [0.5, 0.4],
          [0.16, 0.9],
        ] as const) {
          const g = ctx.createLinearGradient(0, 0, length, 0);
          g.addColorStop(0, alpha(w < 0.2 ? '#ffffff' : color, a));
          g.addColorStop(1, alpha(color, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, -0.6);
          ctx.lineTo(length, -width * w);
          ctx.lineTo(length, width * w);
          ctx.lineTo(0, 0.6);
          ctx.fill();
        }
      },
      angle,
    );
  }

  /** A line that fades in from nothing, through the given points. */
  trail(points: ReadonlyArray<readonly [number, number]>, color: string, width: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1]!;
      const [x1, y1] = points[i]!;
      const t = i / points.length;
      ctx.globalAlpha = 0.25 + t * 0.7;
      ctx.lineWidth = width * (0.25 + 0.75 * t);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The crew's saucer. */
  saucer(x: number, y: number, size: number, turn = 0): void {
    const { ctx } = this;
    this.glow(x, y, size * 2.4, '#6ff2ff', 0.5);
    this.at(
      x,
      y,
      () => {
        ctx.fillStyle = 'rgba(150,240,255,0.75)';
        ctx.beginPath();
        ctx.ellipse(0, -size * 0.16, size * 0.46, size * 0.5, 0, Math.PI, TAU);
        ctx.fill();
        for (const [dx, color] of [
          [-0.24, '#a8f0b8'],
          [0, '#ff9fb8'],
          [0.24, '#9fd8ff'],
        ] as const) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(size * dx, -size * 0.26, size * 0.12, 0, TAU);
          ctx.fill();
        }
        const g = ctx.createLinearGradient(0, -size * 0.3, 0, size * 0.32);
        g.addColorStop(0, '#f4f6ff');
        g.addColorStop(0.5, '#a9b0d8');
        g.addColorStop(1, '#4b4a86');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.3, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffd35c';
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.arc(size * 0.27 * i, size * (0.12 - 0.012 * i * i), size * 0.055, 0, TAU);
          ctx.fill();
        }
      },
      turn,
    );
  }

  /** Loose rocks inside a band. */
  rocks(
    x: number,
    y: number,
    inner: number,
    outer: number,
    count: number,
    color: string,
    squash = 0.36,
  ): void {
    const { ctx } = this;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const [px, py] = this.on(x, y, this.rng.range(inner, outer), this.rng.float() * TAU, squash);
      const r = this.rng.range(0.5, 2.6);
      ctx.fillStyle = i % 3 ? color : '#fff1dc';
      ctx.globalAlpha = this.rng.range(0.5, 1);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        const d = r * this.rng.range(0.7, 1.1);
        ctx.lineTo(px + Math.cos(a) * d, py + Math.sin(a) * d * 0.8);
      }
      ctx.fill();
    }
    ctx.restore();
  }
}
