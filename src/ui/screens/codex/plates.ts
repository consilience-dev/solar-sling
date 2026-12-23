/** One picture per codex entry. `sky` paints the background, `scene` the subject, which also makes the silhouette. */
import type { PaletteId } from '@/contracts';
import { hashString } from '@/core';
import { Brush, H, W } from './brush';

interface Plate {
  palette: PaletteId;
  sky?: { slant?: number; clouds?: number; stars?: number };
  scene(b: Brush): void;
}

const CX = W / 2;
const CY = H / 2;
const TAU = Math.PI * 2;
/** Base, bands and air of a few planets. */
const ROCK = ['#8a5a4a', '#5d3340', '#ffc9a3'] as const;
const SEA = ['#2a78c8', '#5fe0c8', '#a8f0ff'] as const;
const GAS = ['#d99a5c', '#8f4a3a', '#ffe0b0'] as const;
const ICE = ['#7fb8e0', '#4a63c0', '#d8f4ff'] as const;
const PLUM = ['#9a4fb8', '#4c2288', '#ffb0f0'] as const;
type Skin = readonly [string, string, string];

/** Orbit radius, angle, size, skin and an optional ring colour. */
type World = readonly [number, number, number, Skin, string?];

/** Worlds on orbits around (x, y). What is behind the star is drawn before it, and the rest after. */
function system(b: Brush, x: number, y: number, worlds: readonly World[], star: () => void) {
  const half = (isFar: boolean) => {
    for (const [rx] of worlds) b.orbit(x, y, rx, { half: isFar ? 'far' : 'near' });
    for (const [rx, angle, r, skin, ring] of worlds) {
      if (Math.sin(angle) < 0 !== isFar) continue;
      const [px, py] = b.on(x, y, rx, angle);
      b.planet(px, py, r, skin, Math.atan2(y - py, x - px), ring);
    }
  };
  half(true);
  star();
  half(false);
}

/** A path for the ship, sampled from a function of 0..1. */
export const path = (f: (t: number) => [number, number], n = 60): Array<[number, number]> =>
  Array.from({ length: n + 1 }, (_, i) => f(i / n));

/** A neon burger, the sign of the diner. */
export function sign(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  b.glow(x, y, s * 2.6, '#ff7a9c', 0.7);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.13;
  const tube = (color: string, draw: () => void) => {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = s * 0.9;
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  tube('#ffd35c', () => ctx.arc(x, y - s * 0.12, s * 0.72, Math.PI, TAU));
  tube('#7dffb0', () => {
    for (let i = 0; i <= 8; i++)
      ctx.lineTo(x - s * 0.72 + s * 0.18 * i, y + s * (i % 2 ? 0.2 : 0.06));
  });
  tube('#ff7a9c', () => {
    ctx.moveTo(x - s * 0.7, y + s * 0.4);
    ctx.lineTo(x + s * 0.7, y + s * 0.4);
  });
  tube('#ffd35c', () => {
    ctx.moveTo(x - s * 0.66, y + s * 0.62);
    ctx.quadraticCurveTo(x, y + s * 0.92, x + s * 0.66, y + s * 0.62);
  });
  ctx.restore();
}

/** A ring-shaped station with lit windows. */
export function station(b: Brush, x: number, y: number, r: number, squash = 0.3) {
  const { ctx } = b;
  b.glow(x, y, r * 2, '#ffb36a', 0.5);
  b.at(
    x,
    y,
    () => {
      for (const [color, width, dy] of [
        ['#3a2c6e', 0.34, 0.14],
        ['#c8cdf0', 0.24, 0],
        ['#ff8f9c', 0.07, -0.12],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = r * width;
        ctx.beginPath();
        ctx.arc(0, r * dy, r, 0, TAU);
        ctx.stroke();
      }
    },
    -0.08,
    squash,
  );
  ctx.save();
  ctx.fillStyle = '#ffe08a';
  ctx.shadowColor = '#ffb35c';
  ctx.shadowBlur = 5;
  for (let i = 0; i < 26; i++) {
    const [px, py] = b.on(x, y + r * 0.02, r, (i / 26) * TAU, squash, -0.08);
    ctx.fillRect(px - r * 0.035, py - r * 0.035, r * 0.07, r * 0.07);
  }
  ctx.restore();
  // The hub, on spokes.
  ctx.save();
  ctx.strokeStyle = '#8f8cc8';
  ctx.lineWidth = r * 0.05;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(...b.on(x, y, r, (i / 6) * TAU + 0.3, squash, -0.08));
    ctx.stroke();
  }
  const g = ctx.createLinearGradient(x, y - r * 0.4, x, y + r * 0.2);
  g.addColorStop(0, '#fff1dc');
  g.addColorStop(1, '#a35a8c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.36, r * 0.17, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.08, r * 0.24, r * 0.26, 0, Math.PI, TAU);
  ctx.fill();
  ctx.restore();
}

/** Many suns, dense in the middle. */
function swarm(b: Brush, count: number, spread: number, colors: readonly string[]) {
  for (let i = 0; i < count; i++) {
    const a = b.rng.float() * TAU;
    const d = b.rng.float() ** 1.6 * spread;
    const big = b.rng.float();
    const x = CX + Math.cos(a) * d * 1.7;
    const y = CY + Math.sin(a) * d;
    const color = colors[i % colors.length]!;
    b.glow(x, y, 5 + 16 * big ** 4, color, 0.9);
    b.glow(x, y, 1.6 + 2.4 * big ** 3, '#ffffff', 1);
    if (big > 0.9) b.glint(x, y, 13, '#ffffff');
  }
}

/** A young star pillar region: dark fingers against a bright cloud. */
function pillars(b: Brush, color: string) {
  const { ctx } = b;
  ctx.save();
  for (const [x, top, w] of [
    [98, 70, 20],
    [140, 40, 26],
    [186, 84, 18],
  ] as const) {
    const g = ctx.createLinearGradient(x, top, x, H);
    g.addColorStop(0, color);
    g.addColorStop(0.18, '#5a1f3c');
    g.addColorStop(1, '#1a0718');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w, H);
    ctx.bezierCurveTo(x - w * 0.6, H * 0.8, x - w * 1.1, top + 26, x - w * 0.35, top + 5);
    ctx.quadraticCurveTo(x, top - 9, x + w * 0.4, top + 6);
    ctx.bezierCurveTo(x + w * 0.9, top + 34, x + w * 0.5, H * 0.8, x + w * 1.2, H);
    ctx.fill();
    b.glow(x, top, 22, color, 0.5);
  }
  ctx.restore();
}

/** Our galaxy from above, with one stretch lit. */
function galaxy(b: Brush, radius: number, tint: string) {
  const { ctx } = b;
  const squash = 0.46;
  b.glow(CX, CY, 70, '#ffcf8a', 0.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2600; i++) {
    const t = b.rng.float();
    const arm = Math.floor(b.rng.float() * 4) * (Math.PI / 2);
    const r = 14 + t * 118;
    const a = arm + Math.log(r / 14) * 2.1 + (b.rng.float() + b.rng.float() - 1) * 0.42;
    const [x, y] = b.on(CX, CY, r, a, squash, -0.12);
    const lit = Math.abs(r - radius) < 15;
    ctx.globalAlpha = lit ? 0.85 : 0.32;
    ctx.fillStyle = lit ? tint : t < 0.3 ? '#ffd9a0' : '#9fb4ff';
    ctx.beginPath();
    ctx.arc(x, y, lit ? 1 : 0.8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  b.glow(CX, CY, 20, '#fff4dc', 1);
}

const PLATES: Record<string, Plate> = {
  sunlike: {
    palette: 'indigo',
    scene: (b) =>
      system(
        b,
        118,
        92,
        [
          [52, 1.1, 5, ROCK],
          [84, 0.5, 8, SEA],
          [122, 5.7, 7, ICE],
          [158, 0.42, 17, GAS, '#ffd9a8'],
        ],
        () => b.sun(118, 92, 25, '#ffd98a', '#ff9a3c'),
      ),
  },
  redDwarf: {
    palette: 'crimson',
    scene: (b) =>
      system(
        b,
        120,
        98,
        [
          [50, 0.9, 4.5, ROCK],
          [74, 2.4, 5.5, SEA],
          [102, 0.6, 7, PLUM],
          [134, 0.2, 8, ROCK],
        ],
        () => {
          // A flare: a hot fan of gas with loops at its foot.
          b.beam(134, 82, -0.75, 120, 34, '#ff6a3c');
          b.glow(140, 76, 46, '#ff9a5c', 0.9);
          b.sun(120, 98, 27, '#ff8f5c', '#c4203c', 1);
          b.glow(140, 76, 22, '#fff0d0', 0.9);
        },
      ),
  },
  hotJupiter: {
    palette: 'amber',
    scene(b) {
      b.sun(34, 62, 62, '#ffe0a0', '#ff8a2c', 0.8);
      const { ctx } = b;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) {
        const y = 104 + (b.rng.float() - 0.5) * 48;
        const len = 40 + b.rng.float() * 95;
        const g = ctx.createLinearGradient(208, y, 208 + len, y + 14);
        g.addColorStop(0, 'rgba(255,170,110,0.35)');
        g.addColorStop(1, 'rgba(120,140,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(208, y, len, 2);
      }
      ctx.restore();
      b.planet(204, 104, 38, ['#c8553c', '#6a1f4c', '#ffd08a'], Math.PI + 0.25);
    },
  },
  brownDwarf: {
    palette: 'violet',
    sky: { clouds: 0.7 },
    scene: (b) =>
      system(
        b,
        134,
        92,
        [
          [74, 0.8, 5, ROCK],
          [112, 0.35, 8, PLUM],
          [132, 5.5, 5, ICE],
        ],
        () => {
          b.glow(134, 92, 110, '#c03a6c', 0.5);
          b.planet(134, 92, 44, ['#8a2c50', '#4c1440', '#ff7a8c'], -2.4);
        },
      ),
  },
  binary: {
    palette: 'teal',
    scene: (b) =>
      system(
        b,
        CX,
        CY,
        [
          [104, 1.35, 9, SEA, '#c8f0ff'],
          [138, 5.4, 6, ROCK],
        ],
        () => {
          b.orbit(CX, CY, 48);
          b.sun(CX + 46, CY - 5, 17, '#dff0ff', '#4a9cff');
          b.sun(CX - 45, CY + 4, 24, '#ffd08a', '#ff7a2c');
        },
      ),
  },
  triple: {
    palette: 'violet',
    scene(b) {
      b.sun(262, 48, 17, '#cfe4ff', '#5a7cff');
      system(
        b,
        120,
        98,
        [
          [78, 0.7, 8, PLUM],
          [104, 3.7, 6, ICE],
        ],
        () => {
          b.sun(144, 90, 14, '#ffb38a', '#e0503c');
          b.sun(98, 104, 21, '#ffe0a0', '#ff9a3c');
        },
      );
    },
  },
  redGiant: {
    palette: 'crimson',
    scene(b) {
      const { ctx } = b;
      b.sun(96, 108, 88, '#ff8a4c', '#b8242c', 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        ctx.strokeStyle = '#ff9a6c';
        ctx.globalAlpha = 0.22 - i * 0.026;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(96, 108, 100 + i * 12, -1.1, 0.7);
        ctx.stroke();
      }
      ctx.restore();
      b.planet(248, 58, 10, ROCK, 2.8);
      b.planet(276, 128, 6, ICE, 3.2);
    },
  },
  blueGiant: {
    palette: 'indigo',
    scene(b) {
      const { ctx } = b;
      b.glow(120, 90, 150, '#5a8cff', 0.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 110; i++) {
        const a = b.rng.float() * TAU;
        const from = 52 + b.rng.float() * 12;
        const to = from + 12 + b.rng.float() * 60;
        ctx.strokeStyle = i % 4 ? '#7fb0ff' : '#e0c8ff';
        ctx.globalAlpha = 0.1 + b.rng.float() * 0.3;
        ctx.lineWidth = 0.6 + b.rng.float() * 1.6;
        ctx.beginPath();
        ctx.moveTo(120 + Math.cos(a) * from, 90 + Math.sin(a) * from);
        ctx.lineTo(120 + Math.cos(a) * to, 90 + Math.sin(a) * to);
        ctx.stroke();
      }
      ctx.restore();
      b.sun(120, 90, 46, '#d8ecff', '#4a7cff', 0.6);
      b.glint(120, 90, 72, '#cfe4ff');
      const [x, y] = b.on(120, 90, 150, 0.45);
      b.orbit(120, 90, 150, { half: 'near' });
      b.planet(x, y, 9, PLUM, Math.PI + 0.3);
    },
  },
  whiteDwarf: {
    palette: 'teal',
    scene(b) {
      const skin = ['#e8f8ff', '#6fb8d8'] as const;
      b.disk(CX, CY, 34, 96, skin, { half: 'far', density: 0.5 });
      b.rocks(CX, CY, 44, 104, 60, '#9fb8c8', 0.3);
      b.glow(CX, CY, 70, '#9fdcff', 0.9);
      b.glow(CX, CY, 14, '#ffffff', 1);
      b.glint(CX, CY, 58, '#ffffff');
      b.disk(CX, CY, 34, 96, skin, { half: 'near', density: 0.6 });
      b.planet(262, 134, 8, ROCK, -2.6);
    },
  },
  protoDisk: {
    palette: 'amber',
    scene(b) {
      const skin = ['#fff0c8', '#e8803c'] as const;
      b.sun(CX, CY, 14, '#fff0c0', '#ffae4c');
      b.disk(CX, CY, 24, 138, skin, { squash: 0.36 });
      b.rocks(CX, CY, 60, 130, 70, '#c88a5c');
      const { ctx } = b;
      // Gaps swept clean by newborn planets.
      for (const [rx, angle, r] of [
        [66, 0.9, 5],
        [106, 0.4, 7],
      ] as const) {
        ctx.save();
        ctx.strokeStyle = 'rgba(30,10,20,0.75)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(CX, CY, rx, rx * 0.36, -0.12, 0, TAU);
        ctx.stroke();
        ctx.restore();
        const [x, y] = b.on(CX, CY, rx, angle);
        b.planet(x, y, r, GAS, Math.atan2(CY - y, CX - x));
      }
    },
  },
  supernovaRemnant: {
    palette: 'emerald',
    scene(b) {
      const { ctx } = b;
      b.glow(CX, CY, 104, '#3fd8b8', 0.35);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < 300; i++) {
        const a = b.rng.float() * TAU;
        const shell = i % 3 ? 74 : 60;
        const r =
          shell + 7 * Math.sin(a * 5) + 4 * Math.sin(a * 11 + 1) + (b.rng.float() - 0.5) * 12;
        ctx.strokeStyle = ['#ff8a5c', '#6ff2c0', '#8fb8ff', '#ffd9a0'][i % 4]!;
        ctx.globalAlpha = 0.18 + b.rng.float() * 0.55;
        ctx.lineWidth = 0.6 + b.rng.float() * 1.8;
        ctx.beginPath();
        ctx.ellipse(CX, CY, r * 1.18, r, 0.2, a, a + 0.08 + b.rng.float() * 0.3);
        ctx.stroke();
      }
      ctx.restore();
      b.glow(CX, CY, 28, '#cfe8ff', 0.9);
      b.glint(CX, CY, 20, '#ffffff');
    },
  },
  pulsar: {
    palette: 'indigo',
    scene(b) {
      const { ctx } = b;
      b.beam(CX, CY, -0.62, 200, 26, '#7fd8ff');
      b.beam(CX, CY, Math.PI - 0.62, 200, 26, '#7fd8ff');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = '#b8a0ff';
      for (const side of [-1, 1]) {
        for (let i = 1; i <= 5; i++) {
          ctx.globalAlpha = 0.6 - i * 0.08;
          b.at(
            CX,
            CY,
            () => {
              ctx.beginPath();
              ctx.ellipse(side * i * 8.5, 0, i * 8.5, i * 13, 0, 0, TAU);
              ctx.stroke();
            },
            0.95,
          );
        }
      }
      ctx.restore();
      b.glow(CX, CY, 60, '#8fc8ff', 0.9);
      b.glow(CX, CY, 12, '#ffffff', 1);
      b.glint(CX, CY, 34, '#ffffff');
      b.planet(76, 58, 8, ROCK, 0.4);
    },
  },
  blackHole: {
    palette: 'violet',
    scene(b) {
      b.hole(CX, CY, 34);
      b.planet(270, 132, 9, ICE, -2.6);
    },
  },
  xrayBinary: {
    palette: 'rose',
    scene(b) {
      const { ctx } = b;
      b.sun(64, 92, 46, '#ffc08a', '#ff5a3c', 0.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const o = (i - 13) * 0.9;
        ctx.strokeStyle = i % 3 ? '#ff8a5c' : '#fff0c8';
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(104, 90 + o * 1.4);
        ctx.bezierCurveTo(146, 76 + o, 170, 112 + o * 0.6, 208, 98 + o * 0.25);
        ctx.stroke();
      }
      ctx.restore();
      b.beam(226, 92, -1.72, 110, 9, '#9fc8ff');
      b.beam(226, 92, -1.72 + Math.PI, 110, 9, '#9fc8ff');
      b.hole(226, 92, 11, ['#e8f4ff', '#ff9a4c']);
    },
  },
  binaryBlackHole: {
    palette: 'indigo',
    scene(b) {
      const { ctx } = b;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1.6;
      for (const start of [0, Math.PI]) {
        for (let i = 0; i < 260; i++) {
          const a = i * 0.05;
          const r = 40 + a * 11;
          ctx.strokeStyle = i % 2 ? '#8fb8ff' : '#c8a0ff';
          ctx.globalAlpha = Math.max(0, 0.6 - i / 430);
          ctx.beginPath();
          ctx.moveTo(...b.on(CX, CY, r, start + a, 0.5));
          ctx.lineTo(...b.on(CX, CY, r + 0.55, start + a + 0.05, 0.5));
          ctx.stroke();
        }
      }
      ctx.restore();
      b.hole(CX - 36, CY + 8, 17, ['#fff4dc', '#ffa04c'], -0.2);
      b.hole(CX + 38, CY - 9, 12, ['#e8f4ff', '#7fa8ff'], -0.2);
    },
  },
  cluster: {
    palette: 'teal',
    scene: (b) => swarm(b, 90, 74, ['#8fc8ff', '#ffd08a', '#ffffff', '#ff9a7c']),
  },
  outpost: {
    palette: 'rose',
    scene(b) {
      b.planet(274, 196, 70, PLUM, -2.2);
      station(b, 140, 98, 62);
      sign(b, 140, 44, 19);
      b.saucer(240, 78, 13, -0.2);
    },
  },
  sgrA: {
    palette: 'abyss',
    sky: { stars: 3 },
    scene(b) {
      b.hole(CX, CY - 6, 34, ['#fff4dc', '#ffa53c']);
      station(b, 262, 138, 24);
      sign(b, 262, 114, 9);
    },
  },
  'region-localArm': {
    palette: 'indigo',
    scene(b) {
      galaxy(b, 104, '#6fe3f2');
      const [x, y] = b.on(CX, CY, 104, 1.1, 0.46);
      b.glow(x, y, 18, '#6ff2ff', 1);
      b.glint(x, y, 14, '#ffffff');
    },
  },
  'region-sagittariusArm': {
    palette: 'rose',
    sky: { clouds: 1.8 },
    scene(b) {
      b.glow(150, 46, 130, '#ff9ccb', 0.7);
      swarm(b, 16, 60, ['#cfe4ff', '#ffc9e4']);
      pillars(b, '#ffb08a');
    },
  },
  'region-scutumArm': {
    palette: 'emerald',
    sky: { clouds: 1.7, stars: 1.8 },
    scene(b) {
      galaxy(b, 74, '#7dffd0');
    },
  },
  'region-normaArm': {
    palette: 'violet',
    sky: { clouds: 1.5 },
    scene(b) {
      galaxy(b, 48, '#ffb3f0');
    },
  },
  'region-bulge': {
    palette: 'amber',
    sky: { stars: 5, clouds: 1.4 },
    scene(b) {
      b.at(
        CX,
        CY,
        () => {
          b.glow(0, 0, 200, '#ffb04c', 0.75);
          b.glow(0, 0, 90, '#ffe8b8', 0.9);
        },
        -0.3,
        0.42,
      );
      swarm(b, 60, 60, ['#ffc65c', '#ff8a4c', '#ffe0a8']);
    },
  },
  'region-cmz': {
    palette: 'rose',
    sky: { clouds: 3, slant: 0.1 },
    scene(b) {
      const { ctx } = b;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // The long magnetic threads seen in radio light.
      for (let i = 0; i < 34; i++) {
        const x = 30 + b.rng.float() * 260;
        const lean = 14 + b.rng.float() * 16;
        ctx.strokeStyle = i % 3 ? '#ffc0a0' : '#a8f0ff';
        ctx.globalAlpha = 0.2 + b.rng.float() * 0.5;
        ctx.lineWidth = 0.5 + b.rng.float() * 1.3;
        ctx.beginPath();
        ctx.moveTo(x, 10 + b.rng.float() * 40);
        ctx.quadraticCurveTo(x + lean, 90, x + lean * 0.4, 130 + b.rng.float() * 40);
        ctx.stroke();
      }
      ctx.restore();
      b.glow(206, 96, 60, '#ffe0b0', 0.9);
      swarm(b, 14, 60, ['#ffd0e4', '#a8f0ff']);
    },
  },
  'region-nuclearCluster': {
    palette: 'abyss',
    sky: { stars: 6 },
    scene(b) {
      b.glow(CX, CY, 150, '#ffb35c', 0.6);
      swarm(b, 170, 88, ['#ffcf6b', '#ff9a5c', '#9fc8ff', '#ffffff']);
    },
  },
  'region-sgrA': {
    palette: 'violet',
    sky: { stars: 4 },
    scene(b) {
      for (let i = 0; i < 6; i++)
        b.orbit(CX, CY, 60 + i * 20, {
          squash: 0.3 + (i % 3) * 0.16,
          turn: i * 0.55,
          color: '#ffd9a0',
        });
      b.hole(CX, CY, 22, ['#fff4dc', '#ffa53c'], -0.3);
      for (let i = 0; i < 6; i++) {
        const [x, y] = b.on(CX, CY, 60 + i * 20, i * 1.4 + 0.6, 0.3 + (i % 3) * 0.16, i * 0.55);
        b.glow(x, y, 16, '#9fd0ff', 1);
        b.glint(x, y, 9, '#ffffff');
      }
    },
  },
  slingshot: {
    palette: 'teal',
    scene(b) {
      const { ctx } = b;
      b.planet(142, 92, 28, GAS, -2.3);
      ctx.save();
      ctx.strokeStyle = 'rgba(111,242,255,0.8)';
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(142, 92, 54, 0, TAU);
      ctx.stroke();
      ctx.restore();
      // In from the left below, round the far side, and out to the right.
      b.trail(
        path((t) => {
          if (t < 0.3) return [-10 + (152 * t) / 0.3, 146];
          if (t < 0.62) {
            const a = Math.PI / 2 - ((t - 0.3) / 0.32) * 2.2;
            return [142 + Math.cos(a) * 54, 92 + Math.sin(a) * 54];
          }
          const a = Math.PI / 2 - 2.2;
          const s = ((t - 0.62) / 0.38) * 104;
          return [
            142 + Math.cos(a) * 54 + Math.sin(a) * -s * -1,
            92 + Math.sin(a) * 54 - Math.cos(a) * s,
          ];
        }, 120),
        '#8ff6ff',
        3.4,
      );
    },
  },
  'relativity-aberration': {
    palette: 'indigo',
    sky: { clouds: 0.5, stars: 0.3 },
    scene(b) {
      const { ctx } = b;
      b.glow(CX, CY, 90, '#a8c8ff', 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < 420; i++) {
        const a = b.rng.float() * TAU;
        const d = 6 + b.rng.float() ** 2.4 * 170;
        const len = 1 + d * 0.09;
        ctx.strokeStyle = d < 50 ? '#cfe4ff' : d < 100 ? '#fff0d8' : '#ff9a7c';
        ctx.globalAlpha = 0.35 + 0.65 * b.rng.float();
        ctx.lineWidth = 0.5 + b.rng.float() * 1.3;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * d, CY + Math.sin(a) * d);
        ctx.lineTo(CX + Math.cos(a) * (d + len), CY + Math.sin(a) * (d + len));
        ctx.stroke();
      }
      ctx.restore();
      b.saucer(CX, 148, 20);
    },
  },
  'relativity-doppler': {
    palette: 'violet',
    sky: { clouds: 0.5 },
    scene(b) {
      const { ctx } = b;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const colors = ['#ff4a4a', '#ff8a4c', '#ffd35c', '#8fffb0', '#5cc8ff', '#8f7cff'];
      // Waves bunch up ahead of the ship and stretch out behind it.
      for (let i = 1; i <= 11; i++) {
        const r = i * 13;
        const x = 200 - i * 8.6;
        const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
        for (const [k, c] of colors.entries()) g.addColorStop(k / (colors.length - 1), c);
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.95 - i * 0.065;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, CY, r, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
      b.saucer(200, CY, 17);
    },
  },
  'relativity-time': {
    palette: 'amber',
    scene(b) {
      const { ctx } = b;
      const clock = (
        x: number,
        y: number,
        r: number,
        hours: number,
        minutes: number,
        color: string,
      ) => {
        b.glow(x, y, r * 2, color, 0.5);
        ctx.save();
        ctx.fillStyle = 'rgba(16,8,44,0.85)';
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.lineWidth = r * 0.07;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.lineCap = 'round';
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
          ctx.lineTo(x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88);
          ctx.stroke();
        }
        ctx.strokeStyle = '#ffffff';
        for (const [turn, len] of [
          [hours, 0.45],
          [minutes, 0.68],
        ] as const) {
          const a = turn * TAU - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * r * len, y + Math.sin(a) * r * len);
          ctx.stroke();
        }
        ctx.restore();
      };
      // The crew's clock has barely moved. Home has gone round and round.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = '#ffb35c';
        ctx.globalAlpha = 0.5 - i * 0.05;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(222, 84, 58 + i * 4, i * 0.3, i * 0.3 + 4.6);
        ctx.stroke();
      }
      ctx.restore();
      clock(222, 84, 50, 0.62, 0.35, '#ffb35c');
      clock(88, 74, 28, 0.02, 0.09, '#6ff2ff');
      b.saucer(88, 134, 25, -0.08);
    },
  },
  'sgr-a-star': {
    palette: 'abyss',
    sky: { stars: 3 },
    scene: (b) => b.hole(CX, CY, 42, ['#fff4dc', '#ff9a3c'], -0.2),
  },
  'the-diner': {
    palette: 'rose',
    sky: { stars: 2 },
    scene(b) {
      station(b, CX, 118, 104, 0.26);
      sign(b, CX, 50, 34);
      b.saucer(48, 58, 13, 0.2);
    },
  },
};

export const hasPlate = (key: string): boolean => key in PLATES;

const SHADE = { night: '#0a0826', dusk: '#221a5c', shape: '#070418', edge: '#7a6ce0' };

/** Paints an entry's picture to fill the canvas. Without a 2D context (in tests) it does nothing. */
export function paintPlate(canvas: HTMLCanvasElement, key: string, isLocked: boolean): void {
  const plate = PLATES[key];
  const ctx = canvas.getContext('2d');
  if (!plate || !ctx) return;
  const { width, height } = canvas;
  const cover = Math.max(width / W, height / H);
  const fit = (target: CanvasRenderingContext2D) =>
    target.setTransform(cover, 0, 0, cover, (width - W * cover) / 2, (height - H * cover) / 2);
  const seed = hashString(key);
  fit(ctx);
  if (!isLocked) {
    const brush = new Brush(ctx, seed);
    brush.sky(plate.palette, plate.sky);
    plate.scene(brush);
    return;
  }
  const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, W * 0.6);
  g.addColorStop(0, SHADE.dusk);
  g.addColorStop(1, SHADE.night);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const shape = document.createElement('canvas');
  shape.width = width;
  shape.height = height;
  const cut = shape.getContext('2d');
  if (!cut) return;
  fit(cut);
  plate.scene(new Brush(cut, seed));
  cut.setTransform(1, 0, 0, 1, 0, 0);
  cut.globalCompositeOperation = 'source-in';
  cut.fillStyle = SHADE.shape;
  cut.fillRect(0, 0, width, height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = SHADE.edge;
  ctx.shadowBlur = width * 0.02;
  ctx.drawImage(shape, 0, 0);
  ctx.shadowBlur = 0;
}
