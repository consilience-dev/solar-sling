/** The picture for each way a run can end, painted with the codex brushes. */
import type { PaletteId, RunStatus } from '@/contracts';
import { makeRng } from '@/core';
import { CREW_BUSTS } from '../../components/crew';
import { BOX, box, lighten, oval, type Piece, paintObject } from '../../paint/object';
import { paintClouds, paintWorld, SKY_W } from '../../paint/sky';
import { Brush, H, W } from '../codex/brush';
import { path, sign, station } from '../codex/plates';
import type { Table } from './state';

/** How the run ended, with the arrival on the tow truck as an ending of its own. */
export type Ending = Exclude<RunStatus, 'active'> | 'towed';
interface Scene {
  palette: PaletteId;
  seed: number;
  paint(b: Brush, table: Table): void;
}
const CX = W / 2;
const TAU = Math.PI * 2;

const TUNING = {
  ink: '#1b0d26',
  /** In scene units: the ink line, and how far light and shadow reach in from the edge. */
  line: 1.1,
  lit: 0.9,
  shade: 2.6,
  /** Side of a scene unit in the painted sky, which is three times as wide. */
  sky: W / SKY_W,
};

/** Paints a shape as a solid thing: ink line, hard light at the upper left, hard shadow at the lower right. */
function solid(
  b: Brush,
  top: number,
  bottom: number,
  light: string,
  dark: string,
  draw: () => void,
) {
  const { ctx } = b;
  // Small parts get a thinner line and a narrower shadow.
  const k = Math.min(1, Math.max(0.3, (bottom - top) / 16));
  const trace = (by: number) => {
    ctx.save();
    ctx.translate(by, by);
    ctx.beginPath();
    draw();
    ctx.restore();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = TUNING.ink;
  ctx.lineWidth = TUNING.line * 2 * Math.max(0.6, k);
  trace(0);
  ctx.stroke();
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fill();
  trace(-TUNING.shade * k);
  ctx.clip();
  ctx.fillStyle = lighten(light);
  ctx.fill();
  trace(TUNING.lit * k);
  ctx.fillStyle = light;
  ctx.fill();
  ctx.restore();
}

/** Light in flat bands, from the outside in. */
const FIRE = ['#b8432f', '#f0802f', '#ffc04a', '#fff0c4'] as const;

/** A patch of light with ragged, hard edges: one flat colour inside the other. */
function flare(b: Brush, x: number, y: number, r: number, spikes: number, ragged: number) {
  const { ctx } = b;
  FIRE.forEach((color, band) => {
    const size = r * (1 - band * 0.23);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * TAU;
      const d = size * (i % 2 ? 1 - ragged : 1) * b.rng.range(0.9, 1.1);
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fill();
  });
}

/** A black hole with a painted disk: flat rings of fire, and the far side of the disk bent up over the top. */
function hole(b: Brush, x: number, y: number, r: number, turn: number) {
  const { ctx } = b;
  const ring = (from: number, to: number, squash: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * to, r * to * squash, 0, 0, TAU);
    ctx.ellipse(0, 0, r * from, r * from * squash, 0, 0, TAU, true);
    ctx.fill();
  };
  // Dry strokes along the ring, so it looks as if it turns.
  const streaks = (from: number, to: number, squash: number, count: number) => {
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const d = r * b.rng.range(from, to);
      const a = b.rng.float() * TAU;
      ctx.strokeStyle = FIRE[i % 4]!;
      ctx.lineWidth = r * b.rng.range(0.02, 0.07);
      ctx.beginPath();
      ctx.ellipse(0, 0, d, d * squash, 0, a, a + b.rng.range(0.4, 1.3));
      ctx.stroke();
    }
  };
  const disk = (side: -1 | 1) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-r * 5, side < 0 ? -r * 5 : 0, r * 10, r * 5);
    ctx.clip();
    ring(1.5, 3.75, 0.24, TUNING.ink);
    ring(1.55, 3.65, 0.24, FIRE[0]);
    ring(1.55, 3.2, 0.24, FIRE[1]);
    ring(1.55, 2.6, 0.24, FIRE[2]);
    ring(1.55, 2, 0.24, FIRE[3]);
    streaks(1.7, 3.5, 0.24, 26);
    ctx.restore();
  };
  b.at(
    x,
    y,
    () => {
      disk(-1);
      ring(0, 1.72, 1, TUNING.ink);
      ring(0, 1.66, 1, FIRE[0]);
      ring(0, 1.5, 1, FIRE[1]);
      ring(0, 1.33, 1, FIRE[2]);
      ring(0, 1.16, 1, FIRE[3]);
      streaks(1.12, 1.6, 1, 16);
      ring(0, 1, 1, '#0b0620');
      disk(1);
    },
    turn,
  );
}

/** Paints a drawing from the 60 by 60 box with its centre at a point, `size` units wide. */
function thing(b: Brush, pieces: readonly Piece[], x: number, y: number, size: number, turn = 0) {
  const k = size / BOX;
  b.at(
    x,
    y,
    () => {
      b.ctx.scale(k, k);
      b.ctx.translate(-BOX / 2, -BOX / 2);
      paintObject(b.ctx, pieces);
    },
    turn,
  );
}

/** The crew, waiting for the food. Whatever stands in front hides their lower half. */
function crew(b: Brush, x: number, y: number, size: number, gap: number) {
  thing(b, CREW_BUSTS.navigator, x, y, size);
  thing(b, CREW_BUSTS.pilot, x + gap, y, size);
  thing(b, CREW_BUSTS.hungry, x + gap * 2, y, size);
}

/** The saucer, as solid as the food. `half` is the distance from its middle to its rim. */
function saucer(
  b: Brush,
  x: number,
  y: number,
  half: number,
  turn = 0,
  look: readonly Piece[] = SHIP,
) {
  thing(b, look, x, y, half * 2.1, turn);
}
const ship = (lamp: string): readonly Piece[] => [
  ['M14 28a16 18 0 0 1 32 0z', '#7fc4d8'],
  [oval(22, 21, 4.4, 6), '#9a5fd0', { depth: 0.4 }],
  [oval(38, 22, 5.4, 5), '#ef7a3c', { depth: 0.4 }],
  [oval(30, 23, 5, 5.4), '#6fbf4a', { depth: 0.4 }],
  [oval(22, 19, 2.4) + oval(28, 21, 1.8) + oval(32, 21, 1.8), '#fffaf0', { flat: true }],
  [oval(36, 18, 1.8) + oval(40, 18, 1.8), '#fffaf0', { flat: true }],
  [
    oval(22.3, 19, 1.1) +
      oval(28.2, 21, 0.9) +
      oval(32.2, 21, 0.9) +
      oval(36, 18, 0.9) +
      oval(40, 18, 0.9),
    TUNING.ink,
    { flat: true },
  ],
  ['M18 24c1-6 4-9 8-11', '#ffffff', { flat: true, tube: 1.6 }],
  ['M18 37h24l-5 7H23z', '#5a63b8'],
  [oval(30, 32, 28, 8), '#b9bfe0'],
  [oval(30, 28.5, 17, 3.4), '#e08b3e', { depth: 0.4 }],
  [
    oval(8, 33, 1.7) + oval(17, 36, 1.9) + oval(30, 37, 2) + oval(43, 36, 1.9) + oval(52, 33, 1.7),
    lamp,
    { depth: 0.3 },
  ],
];
const SHIP = ship('#ffd35c');
const SHIP_DARK = ship('#6b4a4a');
/** Nobody aboard: the glass, a shine and the hull, without the three heads and their eyes. */
const SHIP_EMPTY = SHIP.filter((_, i) => i === 0 || i > 6);

/** The tow truck of the diner, flying to the right with its hook behind it. */
const TRUCK: readonly Piece[] = [
  ['M4 13 24 34h-8L1 16z', '#ffd35c'],
  [oval(3.5, 14.5, 3.2), '#e8ebff'],
  [box(13, 32, 44, 11, 4), '#e8413c'],
  ['M33 33V20q0-4 4-4h8q3 0 5 4l6 13z', '#fff1dc'],
  ['M39 30V21h6q2 0 3 2l4 7z', '#7fc4d8'],
  [box(37, 11, 8, 5, 2), '#ffb03c'],
  [box(13, 36, 44, 3, 1), '#fff1dc', { flat: true }],
  [oval(22, 46, 7, 4), '#5a63b8'],
  [oval(47, 46, 7, 4), '#5a63b8'],
  [oval(22, 47, 4, 1.8) + oval(47, 47, 4, 1.8), '#8ff0ff', { flat: true }],
];

function burger(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  solid(b, y + s * 0.3, y + s * 0.75, '#e8a04c', '#9a4f24', () =>
    ctx.roundRect(x - s, y + s * 0.34, s * 2, s * 0.4, [s * 0.1, s * 0.1, s * 0.34, s * 0.34]),
  );
  solid(b, y + s * 0.1, y + s * 0.4, '#8a4428', '#4a1f18', () =>
    ctx.roundRect(x - s * 1.04, y + s * 0.12, s * 2.08, s * 0.27, s * 0.13),
  );
  solid(b, y, y + s * 0.3, '#ffd35c', '#f09a2c', () => {
    ctx.moveTo(x - s, y + s * 0.02);
    ctx.lineTo(x + s, y + s * 0.02);
    ctx.lineTo(x + s * 0.5, y + s * 0.26);
    ctx.lineTo(x + s * 0.2, y + s * 0.1);
    ctx.lineTo(x - s * 0.3, y + s * 0.32);
    ctx.closePath();
  });
  solid(b, y - s * 0.14, y + s * 0.1, '#a8f06c', '#3f9a4c', () => {
    ctx.moveTo(x - s * 1.08, y - s * 0.08);
    for (let i = 1; i <= 9; i++)
      ctx.quadraticCurveTo(
        x - s * 1.08 + s * 0.24 * (i - 0.5),
        y + s * (i % 2 ? 0.2 : 0.02),
        x - s * 1.08 + s * 0.24 * i,
        y - s * 0.04,
      );
    ctx.lineTo(x + s, y - s * 0.12);
    ctx.lineTo(x - s, y - s * 0.12);
  });
  solid(b, y - s * 0.95, y - s * 0.08, '#ffc874', '#c8702c', () => {
    ctx.moveTo(x - s, y - s * 0.1);
    ctx.bezierCurveTo(x - s, y - s * 1.2, x + s, y - s * 1.2, x + s, y - s * 0.1);
    ctx.closePath();
  });
  ctx.fillStyle = '#fff1d0';
  for (const [dx, dy, a] of [
    [-0.5, -0.5, -0.5],
    [-0.12, -0.74, 0],
    [0.3, -0.66, 0.4],
    [0.58, -0.42, 0.7],
    [0.06, -0.46, 0.2],
    [-0.28, -0.32, -0.2],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(x + s * dx, y + s * dy, s * 0.075, s * 0.04, a, 0, TAU);
    ctx.fill();
  }
}

function fries(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  for (let i = 0; i < 11; i++) {
    const dx = (i - 5) * s * 0.13;
    const tall = s * (0.75 + 0.4 * b.rng.float());
    b.at(
      x + dx,
      y,
      () =>
        solid(b, -tall, 0, '#ffe08a', '#e89a34', () => ctx.rect(-s * 0.065, -tall, s * 0.13, tall)),
      (i - 5) * 0.05,
    );
  }
  solid(b, y - s * 0.3, y + s * 0.8, '#ff7a8c', '#a82a54', () => {
    ctx.moveTo(x - s * 0.8, y - s * 0.3);
    ctx.quadraticCurveTo(x, y + s * 0.1, x + s * 0.8, y - s * 0.3);
    ctx.lineTo(x + s * 0.56, y + s * 0.78);
    ctx.lineTo(x - s * 0.56, y + s * 0.78);
  });
  b.glint(x, y + s * 0.34, s * 0.26, '#fff1d0');
}

function shake(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = s * 0.1;
  for (const [dx, lean, color] of [
    [-0.24, -0.3, '#ff6f7d'],
    [-0.08, -0.1, '#6ff2ff'],
    [0.1, 0.12, '#a8f06c'],
    [0.26, 0.34, '#ffd35c'],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + s * dx, y - s * 0.6);
    ctx.lineTo(x + s * (dx + lean), y - s * 1.55);
    ctx.stroke();
  }
  ctx.restore();
  solid(b, y - s * 1.05, y - s * 0.5, '#fffaf0', '#f0c0d8', () => {
    ctx.arc(x - s * 0.24, y - s * 0.66, s * 0.27, 0, TAU);
    ctx.arc(x + s * 0.24, y - s * 0.66, s * 0.27, 0, TAU);
    ctx.arc(x, y - s * 0.86, s * 0.28, 0, TAU);
  });
  solid(b, y - s * 1.3, y - s, '#ff8a9c', '#c82a4c', () =>
    ctx.arc(x, y - s * 1.16, s * 0.12, 0, TAU),
  );
  solid(b, y - s * 0.6, y + s * 0.8, '#ffc0dc', '#b85a98', () => {
    ctx.moveTo(x - s * 0.52, y - s * 0.6);
    ctx.lineTo(x + s * 0.52, y - s * 0.6);
    ctx.lineTo(x + s * 0.32, y + s * 0.7);
    ctx.lineTo(x - s * 0.32, y + s * 0.7);
  });
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.38, y - s * 0.5);
  ctx.lineTo(x - s * 0.24, y - s * 0.5);
  ctx.lineTo(x - s * 0.16, y + s * 0.6);
  ctx.lineTo(x - s * 0.24, y + s * 0.6);
  ctx.fill();
}

/** A shard of hull, still wearing its running lights. */
function shard(b: Brush, x: number, y: number, r: number, turn: number, from: number, to: number) {
  const { ctx } = b;
  b.at(
    x,
    y,
    () => {
      solid(b, -r * 0.4, r * 0.4, '#e8ebff', '#4b4a86', () => {
        ctx.moveTo(0, 0);
        ctx.ellipse(0, 0, r, r * 0.42, 0, from, to);
        ctx.lineTo(r * 0.1, r * 0.08);
        ctx.lineTo(-r * 0.06, -r * 0.05);
      });
      ctx.fillStyle = '#ffd35c';
      ctx.beginPath();
      ctx.arc(
        Math.cos((from + to) / 2) * r * 0.8,
        Math.sin((from + to) / 2) * r * 0.32,
        r * 0.06,
        0,
        TAU,
      );
      ctx.fill();
    },
    turn,
  );
}

/** A flat top with a bright front edge, and the shadows of what stands on it. */
function tabletop(
  b: Brush,
  y: number,
  light: string,
  dark: string,
  shadows: ReadonlyArray<readonly [x: number, rx: number]>,
) {
  const { ctx } = b;
  solid(b, y, H, light, dark, () => ctx.rect(-9, y, W + 18, H));
  // The front of the counter, with a painted stripe.
  solid(b, y + 19, H, dark, dark, () => ctx.rect(-9, y + 19, W + 18, H));
  ctx.fillStyle = light;
  ctx.fillRect(0, y + 27, W, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(0, y, W, 2);
  ctx.fillStyle = 'rgba(20,6,40,0.35)';
  for (const [x, rx] of shadows) {
    ctx.beginPath();
    ctx.ellipse(x, y + 10, rx, 5, 0, 0, TAU);
    ctx.fill();
  }
}

function candle(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  b.glow(x, y - s * 1.5, s * 3, '#ffc070', 0.7);
  solid(b, y - s, y, '#fff6e0', '#e0b890', () => ctx.rect(x - s * 0.16, y - s, s * 0.32, s));
  solid(b, y - s * 1.6, y - s, '#ffffff', '#ff9a3c', () => {
    ctx.moveTo(x, y - s * 1.65);
    ctx.quadraticCurveTo(x + s * 0.26, y - s * 1.15, x, y - s * 1.02);
    ctx.quadraticCurveTo(x - s * 0.26, y - s * 1.15, x, y - s * 1.65);
  });
}

/** A burger several storeys high, with a flag on top. */
function tower(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  ctx.strokeStyle = '#fff1d0';
  ctx.lineWidth = s * 0.07;
  ctx.beginPath();
  ctx.moveTo(x, y - s * 2.6);
  ctx.lineTo(x, y - s * 4);
  ctx.stroke();
  solid(b, y - s * 4, y - s * 3.4, '#ff8ab0', '#d0306c', () => {
    ctx.moveTo(x, y - s * 4);
    ctx.quadraticCurveTo(x + s * 0.5, y - s * 3.95, x + s * 0.95, y - s * 3.72);
    ctx.lineTo(x, y - s * 3.45);
  });
  burger(b, x, y, s);
  burger(b, x - s * 0.05, y - s * 0.98, s * 0.92);
  burger(b, x + s * 0.03, y - s * 1.86, s * 0.84);
}

/** A silver dome, lifted just enough to let the light out. */
function cloche(b: Brush, x: number, y: number, s: number) {
  const { ctx } = b;
  solid(b, y - s * 0.06, y + s * 0.14, '#ffffff', '#8f8cc0', () =>
    ctx.ellipse(x, y, s * 1.2, s * 0.13, 0, 0, TAU),
  );
  b.at(
    x,
    y - s * 0.22,
    () => {
      solid(b, -s, 0, '#ffffff', '#7a78b0', () => {
        ctx.arc(0, 0, s, Math.PI, 0);
        ctx.closePath();
      });
      solid(b, -s * 1.2, -s, '#ffffff', '#9a98c8', () => ctx.arc(0, -s * 1.08, s * 0.12, 0, TAU));
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.8, Math.PI * 1.12, Math.PI * 1.42);
      ctx.stroke();
    },
    -0.2,
  );
}

/** Seats at the counter: the plainest table, for the crew and two plates. */
function counter(b: Brush) {
  crew(b, 222, 100, 46, 34);
  tabletop(b, 118, '#c9d2f4', '#3a2a68', [
    [112, 38],
    [180, 22],
  ]);
  burger(b, 112, 100, 32);
  fries(b, 180, 104, 22);
}

/** What stands in front of the crew. The better the table, the closer the window and the taller the food. */
const TABLE_SCENES: Record<Table, (b: Brush) => void> = {
  counter(b) {
    hole(b, 250, 34, 11, -0.12);
    counter(b);
  },
  booth(b) {
    hole(b, 200, 38, 19, -0.12);
    crew(b, 26, 124, 44, 33);
    // A chrome table, with the black hole through the window behind it.
    tabletop(b, 142, '#ffb0c4', '#5c1a58', [
      [142, 32],
      [212, 48],
      [280, 26],
    ]);
    fries(b, 142, 124, 32);
    burger(b, 212, 122, 40);
    shake(b, 280, 126, 32);
  },
  chef(b) {
    hole(b, 180, 66, 34, -0.1);
    crew(b, 20, 130, 40, 27);
    tabletop(b, 146, '#fff2dc', '#8a4a6c', [
      [116, 30],
      [180, 34],
      [240, 20],
      [286, 22],
    ]);
    candle(b, 148, 149, 14);
    candle(b, 212, 149, 14);
    cloche(b, 112, 146, 24);
    tower(b, 180, 130, 24);
    fries(b, 242, 132, 21);
    shake(b, 286, 131, 25);
    for (const [x, y, r] of [
      [92, 62, 7],
      [232, 40, 6],
      [250, 74, 8],
      [36, 92, 5],
    ] as const)
      b.glint(x, y, r, '#fff1d0');
  },
};

/** The saucer comes in on the hook, while the crew is already at the counter. */
function towed(b: Brush) {
  const { ctx } = b;
  hole(b, 298, 62, 8, -0.12);
  counter(b);
  ctx.strokeStyle = TUNING.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(201, 38);
  ctx.lineTo(178, 52);
  ctx.stroke();
  saucer(b, 160, 57, 24, 0.24, SHIP_EMPTY);
  thing(b, TRUCK, 226, 49, 54, -0.08);
}

const SCENES: Record<Ending, Scene> = {
  towed: { palette: 'abyss', seed: 11, paint: towed },
  won: {
    palette: 'abyss',
    seed: 11,
    paint: (b, table) => TABLE_SCENES[table](b),
  },
  starved: {
    palette: 'indigo',
    seed: 5,
    paint(b) {
      const { ctx } = b;
      b.glow(276, 40, 60, '#ffb35c', 0.35);
      station(b, 276, 48, 15);
      sign(b, 276, 34, 5.5);
      saucer(b, 132, 96, 54, 0.12, SHIP_DARK);
      // Its lights are out, and the snack drawer has been checked twice.
      b.at(
        212,
        122,
        () => {
          solid(b, -12, 14, '#e2a56a', '#8a5030', () => ctx.rect(-11, -10, 22, 24));
          ctx.fillStyle = '#5a2f1c';
          ctx.beginPath();
          ctx.ellipse(0, -10, 11, 3, 0, 0, TAU);
          ctx.fill();
        },
        0.7,
      );
      ctx.fillStyle = '#ffd9a0';
      for (const [x, y] of [
        [228, 112],
        [236, 118],
        [232, 104],
        [243, 109],
      ] as const)
        ctx.fillRect(x, y, 1.8, 1.8);
    },
  },
  destroyed: {
    palette: 'crimson',
    seed: 9,
    paint(b) {
      flare(b, CX - 20, 88, 62, 15, 0.42);
      for (let i = 0; i < 46; i++) {
        const a = b.rng.float() * TAU;
        const from = 18 + b.rng.float() * 30;
        const to = from + 10 + b.rng.float() * 46;
        b.trail(
          [
            [CX - 20 + Math.cos(a) * from, 88 + Math.sin(a) * from * 0.8],
            [CX - 20 + Math.cos(a) * to, 88 + Math.sin(a) * to * 0.8],
          ],
          i % 3 ? '#ff9a5c' : '#fff0c8',
          0.8 + b.rng.float(),
        );
      }
      b.rocks(CX - 20, 88, 20, 110, 40, '#8a8fc0', 0.7);
      shard(b, 96, 66, 30, -0.7, 2.4, 4.4);
      shard(b, 176, 52, 24, 0.5, 4.2, 6);
      shard(b, 112, 124, 26, 0.3, 1.2, 3);
      shard(b, 186, 116, 28, -0.4, -0.5, 1.3);
      // The escape pod, with everybody in it.
      b.trail(
        path((t) => [206 + 54 * t, 98 - 34 * t * t - 2 * t], 24),
        '#6ff2ff',
        5,
      );
      saucer(b, 264, 60, 13, -0.4);
    },
  },
  swallowed: {
    palette: 'violet',
    seed: 3,
    paint(b) {
      const { ctx } = b;
      hole(b, 178, 94, 46, -0.18);
      // The ship as seen from outside: slower, redder and longer with every orbit.
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const a = 3 - t * 1.5;
        const r = 150 - t * 98;
        ctx.save();
        ctx.globalAlpha = 0.95 - t * 0.7;
        ctx.filter = `sepia(${t.toFixed(2)}) hue-rotate(${Math.round(-t * 45)}deg) saturate(${(1 + t * 4).toFixed(1)})`;
        const x = 178 + Math.cos(a) * r;
        const y = 94 - Math.sin(a) * r * 0.5;
        saucer(b, x, y, 15 - t * 9, 0.4 + t);
        ctx.restore();
        b.glow(x, y, 20 - t * 8, '#ff2a1c', t * 0.9);
      }
    },
  },
  abandoned: {
    palette: 'teal',
    seed: 8,
    paint(b) {
      const { ctx } = b;
      paintWorld(ctx, b.rng, 56, 128, 62, ['#3f86cf', '#28509a', '#c4f0ff']);
      station(b, 284, 38, 12);
      sign(b, 284, 27, 4.5);
      b.trail(
        path((t) => [270 - 70 * t, 48 + 22 * t], 24),
        '#6ff2ff',
        4,
      );
      saucer(b, 188, 76, 24, 0.24);
      // Toast. It is fine toast.
      b.at(
        136,
        60,
        () => {
          solid(b, -14, 14, '#ffd9a0', '#b8703c', () => {
            ctx.roundRect(-12, -12, 24, 24, [9, 9, 3, 3]);
          });
          solid(b, -9, 10, '#fff0c8', '#e8b070', () => {
            ctx.roundRect(-9, -9, 18, 18, [7, 7, 2, 2]);
          });
        },
        -0.3,
      );
    },
  },
};

/** Paints an ending. Without a 2D context (in tests) it does nothing. */
export function paintEnding(canvas: HTMLCanvasElement, ending: Ending, table: Table): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scene = SCENES[ending];
  const scale = Math.max(canvas.width / W, canvas.height / H);
  ctx.setTransform(
    scale,
    0,
    0,
    scale,
    (canvas.width - W * scale) / 2,
    (canvas.height - H * scale) / 2,
  );
  const brush = new Brush(ctx, scene.seed);
  ctx.save();
  ctx.scale(TUNING.sky, TUNING.sky);
  paintClouds(ctx, scene.palette, makeRng(scene.seed));
  ctx.restore();
  scene.paint(brush, table);
}

export const paletteOf = (ending: Ending): PaletteId => SCENES[ending].palette;
