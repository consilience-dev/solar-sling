import { BoxGeometry, ExtrudeGeometry, Shape, TorusGeometry, Vector2 } from 'three';
import type { Glow, StationModel } from './model';
import { type Look, Mat, type P2, type P3, Parts, Rig } from './parts';

const COLORS = {
  cream: '#fff0d6',
  coral: '#e8564f',
  teal: '#1f7d8c',
  plum: '#4a1c52',
  steel: '#c9c4de',
  bulb: '#ffc27a',
  arrow: '#ff9d1f',
  shake: '#ff9ec0',
  mat: '#ff9a5c',
};

const TUNING = {
  segments: 40,
  stripes: 7,
  canopyRadius: 0.74,
  hatchHalfAngle: 0.95,
  arrowScale: 0.86,
  arrowDepth: 0.07,
  arrowBulbs: 11,
};

/** Centre line of the arrow: up from the roof, over, and down to the hatch. */
function arrowPath(t: number): P2 {
  const a = Math.PI * (0.98 - 1.02 * t);
  return [Math.cos(a) * 0.34, Math.sin(a) * 0.36 - (t > 0.98 ? 0.02 : 0)];
}

function addBody(parts: Parts): void {
  const n = TUNING.segments;
  const half = TUNING.hatchHalfAngle;
  const chrome: Look = { mat: Mat.Chrome, color: COLORS.steel };
  parts.lathe(
    [
      [0, -0.62],
      [0.05, -0.6],
      [0.09, -0.52],
      [0.24, -0.47],
      [0.42, -0.38],
      [0.52, -0.27],
    ],
    n,
    { ...chrome, outline: true },
  );
  parts.lathe(
    [
      [0.52, -0.27],
      [0.545, -0.17],
    ],
    n,
    { mat: Mat.Checker, color: COLORS.cream, repeat: [32, 2], spill: 0.35 },
  );
  const wall: P2[] = [
    [0.54, -0.17],
    [0.55, 0],
    [0.5, 0.33],
  ];
  // LatheGeometry angles start at +Z, where the hatch is.
  parts.lathe(wall, 22, { mat: Mat.Paint, color: COLORS.teal, outline: true }, {}, [
    half,
    Math.PI * 2 - half * 2,
  ]);
  parts.lathe(wall, 16, { mat: Mat.Window, repeat: [3, 1], phase: 9, outline: true }, {}, [
    -half,
    half * 2,
  ]);
  // Counter with rounded lip, sticking out under the hatch.
  parts.lathe(
    [
      [0.54, -0.2],
      [0.66, -0.185],
      [0.675, -0.17],
      [0.66, -0.155],
      [0.54, -0.15],
    ],
    18,
    { ...chrome, spill: 1, outline: true },
    {},
    [-half - 0.05, half * 2 + 0.1],
  );
  for (const side of [-1, 1]) {
    const at = (y: number): P3 => [Math.sin(side * half) * 0.55, y, Math.cos(side * half) * 0.55];
    parts.bar(at(-0.18), at(0.33), 0.025, { ...chrome, spill: 0.6 }, 6);
  }
  // Two orders ready on the counter.
  parts.lathe(
    [
      [0.03, 0],
      [0.042, 0.1],
      [0, 0.1],
    ],
    8,
    { mat: Mat.Paint, color: COLORS.coral, spill: 0.8 },
    { at: [0.2, -0.155, 0.57] },
  );
  parts.lathe(
    [
      [0.055, 0],
      [0.07, 0.025],
      [0.055, 0.06],
      [0, 0.075],
    ],
    8,
    { mat: Mat.Paint, color: COLORS.arrow, spill: 0.8 },
    { at: [-0.17, -0.155, 0.58] },
  );
}

function addCanopy(parts: Parts): void {
  const T = TUNING;
  const R = T.canopyRadius;
  const stripes: Look = {
    mat: Mat.Stripes,
    rig: Rig.Ring,
    color: COLORS.coral,
    repeat: [T.stripes * 2, 1],
  };
  parts.lathe(
    [
      [R, 0.31],
      [R * 0.86, 0.4],
      [R * 0.55, 0.5],
      [R * 0.25, 0.59],
      [0.12, 0.64],
    ],
    T.stripes * 6,
    { ...stripes, outline: true },
  );
  parts.lathe(
    [
      [R + 0.015, 0.2],
      [R, 0.31],
    ],
    T.stripes * 6,
    { ...stripes, mat: Mat.Fringe, spill: 0.4 },
  );
  parts.add(
    new TorusGeometry(R, 0.016, 5, T.stripes * 6),
    { mat: Mat.Chrome, rig: Rig.Ring, color: COLORS.steel },
    { at: [0, 0.31, 0], turn: [Math.PI / 2, 0, 0] },
  );
}

/** A giant milkshake on the roof, in the sign's upright plane. */
function addShake(parts: Parts): void {
  const at = { at: [-0.02, 0.05, 0] as P3, scale: 0.94 };
  const paint = (color: string): Look => ({ mat: Mat.Paint, rig: Rig.Sign, color, outline: true });
  parts.lathe(
    [
      [0.1, 0],
      [0.115, 0.03],
      [0.17, 0.32],
      [0.185, 0.33],
      [0.185, 0.355],
    ],
    18,
    { mat: Mat.Stripes, rig: Rig.Sign, color: COLORS.teal, repeat: [10, 1], outline: true },
    at,
  );
  parts.lathe(
    [
      [0.18, 0.35],
      [0.2, 0.4],
      [0.165, 0.45],
      [0.15, 0.47],
      [0.155, 0.5],
      [0.1, 0.55],
      [0.05, 0.58],
      [0, 0.6],
    ],
    18,
    paint(COLORS.shake),
    at,
  );
  parts.ball([-0.02, 0.05 + 0.6, 0.02], 0.055, paint('#d6223f'), 10);
  parts.bar([0.06, 0.5, 0.02], [0.2, 0.82, 0.02], 0.024, paint(COLORS.cream), 7);
}

function addArrow(parts: Parts, glows: Glow[]): void {
  const T = TUNING;
  const s = T.arrowScale;
  const steps = 14;
  const half = 0.085;
  const left: P2[] = [];
  const right: P2[] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, y] = arrowPath((i / steps) * 0.98);
    const k = half / Math.hypot(x, y);
    left.push([x * (1 + k), y * (1 + k)]);
    right.push([x * (1 - k), y * (1 - k)]);
  }
  const [ex, ey] = arrowPath(1);
  const outline: P2[] = [
    ...left,
    [ex + 0.2, ey + 0.01],
    [ex - 0.02, ey - 0.27],
    [ex - 0.23, ey + 0.01],
    ...right.reverse(),
  ];
  const arrow = new Parts();
  const shape = (grow: number) => {
    const inset = outline.map(([x, y]) => new Vector2(x, y));
    const g = new ExtrudeGeometry(new Shape(inset), {
      depth: T.arrowDepth,
      bevelEnabled: grow > 0,
      bevelSize: grow,
      bevelThickness: 0.02,
      bevelSegments: 1,
    });
    return g;
  };
  arrow.add(
    shape(0.028),
    { mat: Mat.Paint, rig: Rig.Sign, color: COLORS.plum, outline: true },
    { at: [0, 0, -T.arrowDepth] },
  );
  arrow.add(
    shape(0),
    { mat: Mat.Mat, rig: Rig.Sign, color: COLORS.arrow, phase: 1 },
    { at: [0, 0, 0.0] },
  );
  for (let i = 0; i < T.arrowBulbs; i++) {
    const t = i / (T.arrowBulbs - 1);
    const [x, y] = arrowPath(t);
    const at: P3 = [x, i === T.arrowBulbs - 1 ? y - 0.07 : y, T.arrowDepth + 0.012];
    arrow.ball(at, 0.036, { mat: Mat.Bulb, rig: Rig.Sign, color: COLORS.bulb, phase: -t * 1.6 }, 6);
  }
  const at: P3 = [0.55, 0.08, 0.16];
  // A stout post carries the sign's tail down into the roof.
  const post: Look = { mat: Mat.Chrome, rig: Rig.Sign, color: COLORS.steel, outline: true };
  arrow.bar([-0.345, -0.32, -0.04], [-0.345, 0.04, -0.04], 0.045, post, 8);
  arrow.ball([-0.345, -0.3, -0.04], 0.075, post, 10);
  parts.append(arrow, s, at);
  glows.push({
    kind: 'halo',
    at: [at[0], at[1] + 0.1, at[2] + 0.1],
    size: 0.62,
    color: COLORS.arrow,
    strength: 0.2,
    rig: Rig.Sign,
  });
}

function addDock(parts: Parts): void {
  const chrome: Look = { mat: Mat.Chrome, color: COLORS.steel, outline: true };
  parts.bar([-0.4, -0.3, 0.1], [-0.86, -0.3, 0.32], 0.045, chrome, 8);
  parts.add(
    new BoxGeometry(0.1, 0.1, 0.1),
    { mat: Mat.Paint, color: COLORS.coral, outline: true },
    { at: [-0.62, -0.3, 0.205], turn: [0, 0.44, 0] },
  );
  parts.lathe(
    [
      [0, -0.05],
      [0.13, -0.04],
      [0.15, 0],
      [0.13, 0.02],
      [0, 0.022],
    ],
    16,
    { mat: Mat.Paint, color: COLORS.cream, outline: true },
    { at: [-0.9, -0.29, 0.34] },
  );
  parts.lathe(
    [
      [0.09, 0],
      [0, 0.001],
    ],
    14,
    { mat: Mat.Mat, color: COLORS.mat, phase: 1 },
    { at: [-0.9, -0.262, 0.34] },
  );
}

export function buildKiosk(): StationModel {
  const parts = new Parts();
  const glows: Glow[] = [];
  addBody(parts);
  addCanopy(parts);
  addShake(parts);
  addArrow(parts, glows);
  addDock(parts);
  glows.push({
    kind: 'halo',
    at: [0, -0.02, 0.72],
    size: 0.62,
    color: '#ffb066',
    strength: 0.28,
    rig: Rig.Body,
  });
  return {
    parts,
    glows,
    mat: [-0.9, -0.262, 0.34],
    lift: [0.42, 0.14],
    shift: -0.2,
    signAt: [0, 0.57, 0],
    rotorAt: [0, 0],
    ringRate: 0.03,
    rotorRate: 0,
    sway: 0.22,
    lamp: { at: [0, 0, 0.85], onSign: false, color: '#ffae60', reach: 0.34 },
  };
}
