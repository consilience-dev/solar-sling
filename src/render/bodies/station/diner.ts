import {
  BoxGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts';
import type { Glow, StationModel } from './model';
import { type Look, Mat, type P2, type P3, Parts, type Placement, Rig } from './parts';

const COLORS = {
  cream: '#f3dfc6',
  plum: '#4a1c52',
  teal: '#1d6f86',
  tealDark: '#17405f',
  copper: '#c8703a',
  rose: '#ff3d92',
  gold: '#ffa42e',
  milk: '#ffe9d0',
  bulb: '#ffc27a',
  mat: '#ff5a8c',
  steel: '#c9c4de',
};

const TUNING = {
  segments: 84,
  hubSegments: 44,
  panes: 26,
  hubPanes: 12,
  checks: 66,
  hubChecks: 30,
  ringOuter: 0.86,
  ringInner: 0.6,
  roofBulbs: 28,
  skylights: 13,
  spokes: 4,
  saucers: 5,
  saucerOrbit: 0.985,
  saucerSize: 0.125,
  signScale: 0.56,
  boardDepth: 0.09,
  boardBulbs: 26,
  tube: 0.036,
  innerTube: 0.017,
  starRadius: 0.27,
  armAngle: 0.62,
  armReach: 1.14,
  armHeight: -0.21,
  padRadius: 0.19,
};

/** Centre of the star on the sign plane, also used by the shader to light the panel. */
export const STAR_AT: P2 = [0.63, 0.5];

/** Block letter A: outside edge, the hole, and the thin tubes down the middle of the strokes. */
const LETTER: P2[] = [
  [-0.5, -0.6],
  [-0.11, 0.62],
  [0.11, 0.62],
  [0.5, -0.6],
  [0.26, -0.6],
  [0.18, -0.31],
  [-0.18, -0.31],
  [-0.26, -0.6],
];
const LETTER_HOLE: P2[] = [
  [0, 0.31],
  [0.125, -0.1],
  [-0.125, -0.1],
];
const LETTER_CORE: P2[][] = [
  [
    [-0.365, -0.52],
    [0, 0.53],
    [0.365, -0.52],
  ],
  [
    [-0.2, -0.205],
    [0.2, -0.205],
  ],
];

/** Lopsided atomic-age panel that holds the letter and carries the star on its raised corner. */
const BOARD: P2[] = [
  [-0.74, -0.74],
  [0, -0.8],
  [0.72, -0.76],
  [0.8, -0.35],
  [0.9, 0.1],
  [1.04, 0.5],
  [0.88, 0.9],
  [0.45, 0.9],
  [0, 0.84],
  [-0.42, 0.78],
  [-0.56, 0.2],
  [-0.78, -0.35],
];

function starPoints(center: P2, outer: number, inner: number): P2[] {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2;
    return [center[0] + Math.sin(a) * r, center[1] + Math.cos(a) * r];
  });
}

const ring = (count: number, radius: number, y: number, offset = 0): P3[] =>
  Array.from({ length: count }, (_, i) => {
    const a = ((i + offset) / count) * Math.PI * 2;
    return [Math.sin(a) * radius, y, Math.cos(a) * radius];
  });

function addRing(parts: Parts): void {
  const T = TUNING;
  const { ringOuter: R, ringInner: r, segments: n } = T;
  const chrome: Look = { mat: Mat.Chrome, rig: Rig.Ring, color: COLORS.steel };
  const paint = (color: string, more: Partial<Look> = {}): Look => ({
    mat: Mat.Paint,
    rig: Rig.Ring,
    color,
    ...more,
  });
  // A closed silhouette for the outline, hidden inside the shell.
  parts.lathe(
    [
      [r, -0.05],
      [r + 0.07, -0.13],
      [R - 0.1, -0.13],
      [R, -0.05],
      [R + 0.05, 0.215],
      [(R + r) / 2, 0.275],
      [r - 0.02, 0.23],
      [r, -0.05],
    ],
    48,
    paint(COLORS.plum, { outline: 'only' }),
  );
  parts.lathe(
    [
      [r + 0.02, -0.07],
      [r + 0.08, -0.145],
      [R - 0.12, -0.15],
      [R - 0.03, -0.1],
      [R + 0.015, -0.05],
    ],
    n,
    { ...chrome, color: '#a99fd0' },
  );
  const checks: Look = { mat: Mat.Checker, rig: Rig.Ring, color: COLORS.cream, spill: 0.25 };
  parts.lathe(
    [
      [R + 0.012, -0.05],
      [R + 0.02, 0.012],
    ],
    n,
    { ...checks, repeat: [T.checks, 2] },
  );
  parts.lathe(
    [
      [R + 0.006, 0.015],
      [R + 0.006, 0.202],
    ],
    n,
    { mat: Mat.Window, rig: Rig.Ring, repeat: [T.panes, 1] },
  );
  for (const [radius, y] of [
    [R + 0.016, 0.014],
    [R + 0.022, 0.203],
    [r - 0.012, 0.014],
  ] as const) {
    parts.add(new TorusGeometry(radius, 0.0095, 6, n), chrome, {
      at: [0, y, 0],
      turn: [Math.PI / 2, 0, 0],
    });
  }
  parts.lathe(
    [
      [R + 0.01, 0.203],
      [R + 0.062, 0.213],
      [R + 0.07, 0.228],
      [R + 0.056, 0.242],
    ],
    n,
    { ...paint(COLORS.rose), spill: 0.5 },
  );
  parts.lathe(
    [
      [R + 0.056, 0.242],
      [R - 0.03, 0.272],
      [(R + r) / 2, 0.286],
      [r + 0.02, 0.268],
      [r - 0.03, 0.24],
    ],
    n,
    { mat: Mat.Panels, rig: Rig.Ring, color: COLORS.teal, repeat: [T.panes, 1] },
  );
  parts.lathe(
    [
      [r - 0.03, 0.24],
      [r - 0.03, 0.215],
      [r, 0.205],
    ],
    n,
    { ...paint(COLORS.cream), spill: 0.6 },
  );
  parts.lathe(
    [
      [r - 0.004, 0.205],
      [r - 0.004, 0.014],
    ],
    n,
    { mat: Mat.Window, rig: Rig.Ring, repeat: [18, -1] },
  );
  parts.lathe(
    [
      [r - 0.01, 0.014],
      [r + 0.02, -0.07],
    ],
    n,
    { ...checks, repeat: [48, 2] },
  );
  ring(T.roofBulbs, R + 0.066, 0.232).forEach((at, i) => {
    const look = { mat: Mat.Bulb, rig: Rig.Ring, color: COLORS.bulb, phase: i / 4 };
    parts.ball(at, 0.0125, look, 6);
  });

  // Round skylights: warm dots that tell the diner apart from above.
  ring(T.skylights, (R + r) / 2, 0.278, 0.5).forEach((at) => {
    parts.lathe(
      [
        [0.036, 0],
        [0.03, 0.014],
        [0, 0.02],
      ],
      10,
      { mat: Mat.Mat, rig: Rig.Ring, color: COLORS.bulb, phase: 2 },
      { at },
    );
  });

  for (let i = 0; i < T.spokes; i++) {
    const a = ((i + 0.5) / T.spokes) * Math.PI * 2;
    const on = (d: number, y: number): P3 => [Math.sin(a) * d, y, Math.cos(a) * d];
    parts.bar(on(0.24, 0.05), on(r + 0.03, 0.05), 0.052, { ...chrome, outline: true }, 12);
    for (let k = 0; k < 3; k++) {
      const look: Look = { mat: Mat.Mat, rig: Rig.Ring, color: '#ffb060', phase: 1 };
      const d = 0.36 + k * 0.085;
      parts.bar(on(d - 0.025, 0.05), on(d + 0.025, 0.05), 0.0535, look, 12);
    }
  }
}

function addHub(parts: Parts): void {
  const n = TUNING.hubSegments;
  const chrome: Look = { mat: Mat.Chrome, rig: Rig.Ring, color: COLORS.steel };
  parts.lathe(
    [
      [0, -0.36],
      [0.03, -0.35],
      [0.045, -0.29],
      [0.09, -0.24],
      [0.2, -0.2],
      [0.27, -0.13],
    ],
    n,
    { ...chrome, outline: true },
  );
  parts.lathe(
    [
      [0.272, -0.13],
      [0.292, -0.05],
    ],
    n,
    {
      mat: Mat.Checker,
      rig: Rig.Ring,
      color: COLORS.cream,
      repeat: [TUNING.hubChecks, 2],
      spill: 0.3,
    },
  );
  parts.lathe(
    [
      [0.285, -0.05],
      [0.285, 0.14],
    ],
    n,
    { mat: Mat.Window, rig: Rig.Ring, repeat: [TUNING.hubPanes, 1], phase: 5 },
  );
  parts.lathe(
    [
      [0.28, 0.135],
      [0.35, 0.145],
      [0.362, 0.16],
      [0.35, 0.178],
    ],
    n,
    { mat: Mat.Paint, rig: Rig.Ring, color: COLORS.rose, spill: 0.6, outline: true },
  );
  parts.lathe(
    [
      [0.35, 0.178],
      [0.27, 0.225],
      [0.17, 0.26],
    ],
    n,
    {
      mat: Mat.Panels,
      rig: Rig.Ring,
      color: COLORS.teal,
      repeat: [TUNING.hubPanes, 1],
      outline: true,
    },
  );
  parts.lathe(
    [
      [0.17, 0.255],
      [0.17, 0.3],
      [0.155, 0.31],
      [0.115, 0.312],
      [0.115, 0.35],
      [0.1, 0.36],
      [0, 0.362],
    ],
    28,
    { ...chrome, outline: true },
  );
}

function addSign(parts: Parts, glows: Glow[]): void {
  const T = TUNING;
  const s = T.signScale;
  const lift = 0.98;
  const z = T.boardDepth / 2;
  const curve = new CatmullRomCurve3(
    BOARD.map(([x, y]) => new Vector3(x, y, 0)),
    true,
    'catmullrom',
    0.5,
  );
  const outline = curve.getSpacedPoints(56).slice(0, -1);
  const board = new ExtrudeGeometry(new Shape(outline.map((p) => new Vector2(p.x, p.y))), {
    depth: T.boardDepth,
    bevelEnabled: false,
  });
  board.translate(0, 0, -T.boardDepth / 2);
  // ExtrudeGeometry's texture coordinates on the face are x and y, so the shader can light the panel from the tubes.
  const sign = new Parts();
  sign.add(board, { mat: Mat.Board, rig: Rig.Sign, color: COLORS.plum, outline: true });
  sign.add(new TubeGeometry(curve, 72, 0.034, 7, true), {
    mat: Mat.Chrome,
    rig: Rig.Sign,
    color: COLORS.steel,
    outline: true,
  });
  curve
    .getSpacedPoints(T.boardBulbs)
    .slice(0, -1)
    .forEach((p, i) => {
      const at: P3 = [p.x, p.y, 0.036];
      sign.ball(at, 0.029, { mat: Mat.Bulb, rig: Rig.Sign, color: COLORS.bulb, phase: i / 5 }, 6);
    });
  const neon = (color: string, phase: number): Look => ({
    mat: Mat.Neon,
    rig: Rig.Sign,
    color,
    phase,
  });
  sign.tube(LETTER, z + 0.05, T.tube, neon(COLORS.rose, 0), true);
  sign.tube(LETTER_HOLE, z + 0.05, T.tube * 0.8, neon(COLORS.rose, 0), true);
  for (const stroke of LETTER_CORE) {
    sign.tube(stroke, z + 0.04, T.innerTube, neon(COLORS.milk, 1), false);
  }
  const star = (k: number) => starPoints(STAR_AT, T.starRadius * k, T.starRadius * 0.45 * k);
  sign.tube(star(1), z + 0.05, T.tube * 0.86, neon(COLORS.gold, 2), true);
  sign.tube(star(0.5), z + 0.04, T.innerTube, neon(COLORS.milk, 2), true);

  // Pylon legs, drawn in the sign's own plane so they stay joined to the panel.
  for (const x of [-0.24, 0.24]) {
    const look: Look = { mat: Mat.Chrome, rig: Rig.Sign, color: COLORS.steel, outline: true };
    sign.bar([x * 0.55, -1.02, -0.02], [x, -0.6, -0.02], 0.036, look, 8);
  }

  // Spinning starburst with the beacon lamp in its middle.
  const hub: P3 = [-0.42, 1.04, 0];
  sign.bar([-0.42, 0.74, -0.02], hub, 0.022, {
    mat: Mat.Chrome,
    rig: Rig.Sign,
    color: COLORS.steel,
  });
  sign.ball(hub, 0.085, { mat: Mat.Lamp, rig: Rig.SignRotor, color: COLORS.bulb }, 12);
  for (let i = 0; i < 12; i++) {
    // Even directions on a sphere, from the vertices of an icosahedron.
    const y = i === 0 ? 1 : i === 11 ? -1 : i <= 5 ? 0.447 : -0.447;
    const a = i <= 5 ? i * 1.2566 : i * 1.2566 + 0.6283;
    const c = Math.sqrt(1 - y * y);
    const d: P3 = [c * Math.sin(a), y, c * Math.cos(a)];
    const reach = i % 2 === 0 ? 0.25 : 0.18;
    const tip: P3 = [hub[0] + d[0] * reach, hub[1] + d[1] * reach, hub[2] + d[2] * reach];
    if (i === 11) continue;
    sign.bar(
      hub,
      tip,
      0.011,
      { mat: Mat.Chrome, rig: Rig.SignRotor, color: COLORS.steel },
      5,
      0.007,
    );
    const color = i % 2 === 0 ? COLORS.gold : COLORS.rose;
    sign.ball(tip, 0.025, { mat: Mat.Bulb, rig: Rig.SignRotor, color, phase: i / 3 }, 6);
  }
  parts.append(sign, s, [0, lift * s, 0]);
  const place = (x: number, y: number, dz: number): P3 => [x * s, (y + lift) * s, dz * s];
  glows.push(
    {
      kind: 'halo',
      at: place(0, 0, 0.12),
      size: 0.86,
      color: COLORS.rose,
      strength: 0.16,
      rig: Rig.Sign,
    },
    {
      kind: 'halo',
      at: place(...STAR_AT, 0.14),
      size: 0.36,
      color: COLORS.gold,
      strength: 0.22,
      rig: Rig.Sign,
    },
    {
      kind: 'halo',
      at: place(hub[0], hub[1], 0.12),
      size: 0.24,
      color: COLORS.bulb,
      strength: 0.9,
      rig: Rig.Sign,
    },
  );
  for (const side of [-1, 1]) {
    glows.push({
      kind: 'beam',
      at: place(...hub),
      toward: [side, 0.06, 0],
      size: 0.17,
      length: 1.0,
      color: '#ffd9a0',
      strength: 0.55,
      rig: Rig.SignRotor,
    });
  }
}

/** Customers' saucers, nosed in under the windows. One of them parked badly. */
function addSaucers(parts: Parts, rng: Rng): void {
  const T = TUNING;
  const paints = ['#79c9a5', '#e98a63', '#a98be0', '#f0c987', '#d3628f'];
  for (let i = 0; i < T.saucers; i++) {
    const a = ((i + rng.range(0.25, 0.75)) / T.saucers) * Math.PI * 2;
    const size = T.saucerSize * rng.range(0.85, 1.2);
    const lean = i === 2 ? 0.42 : rng.range(-0.08, 0.08);
    const place = {
      at: [Math.sin(a) * T.saucerOrbit, -0.05, Math.cos(a) * T.saucerOrbit] as P3,
      turn: [lean, 0, lean * 0.7] as P3,
      scale: size,
    };
    const paint: Look = { mat: Mat.Paint, rig: Rig.Ring, color: paints[i % paints.length]! };
    parts.lathe(
      [
        [0, -0.26],
        [0.5, -0.2],
        [1, 0],
        [0.95, 0.07],
        [0.5, 0.2],
      ],
      18,
      { ...paint, spill: 0.35, outline: true },
      place,
    );
    parts.lathe(
      [
        [0.52, 0.18],
        [0.48, 0.42],
        [0.28, 0.62],
        [0, 0.68],
      ],
      12,
      { mat: Mat.Glass, rig: Rig.Ring, color: paints[(i + 2) % paints.length]!, outline: true },
      place,
    );
  }
}

function addDock(parts: Parts, glows: Glow[]): void {
  const T = TUNING;
  const dir: P2 = [Math.sin(T.armAngle), Math.cos(T.armAngle)];
  const on = (d: number, y: number): P3 => [dir[0] * d, y, dir[1] * d];
  const y = T.armHeight;
  const chrome: Look = { mat: Mat.Chrome, color: COLORS.steel, outline: true };
  parts.bar(on(0.05, y - 0.06), on(T.armReach - 0.1, y - 0.02), 0.034, chrome, 10);
  parts.bar(on(0.05, y - 0.12), on(T.armReach - 0.1, y - 0.03), 0.014, chrome, 6);
  const place: Placement = { at: on(T.armReach, y) };
  parts.lathe(
    [
      [0, -0.07],
      [0.1, -0.06],
      [T.padRadius, -0.02],
      [T.padRadius + 0.012, 0],
      [T.padRadius, 0.016],
    ],
    32,
    { mat: Mat.Paint, color: COLORS.cream, outline: true },
    place,
  );
  parts.lathe(
    [
      [T.padRadius, 0.016],
      [0, 0.0165],
    ],
    32,
    { mat: Mat.Paint, color: COLORS.tealDark },
    place,
  );
  // The welcome mat lies across the arm, facing whoever lands.
  parts.add(
    new BoxGeometry(0.25, 0.012, 0.15),
    { mat: Mat.Mat, color: COLORS.mat },
    { at: on(T.armReach, y + 0.024), turn: [0, T.armAngle, 0] },
  );
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const at: P3 = [
      dir[0] * T.armReach + Math.sin(a) * T.padRadius,
      y + 0.014,
      dir[1] * T.armReach + Math.cos(a) * T.padRadius,
    ];
    parts.ball(at, 0.013, { mat: Mat.Bulb, color: COLORS.bulb, phase: i / 5 }, 6);
  }
  glows.push({
    kind: 'halo',
    at: on(T.armReach, y + 0.08),
    size: 0.32,
    color: COLORS.mat,
    strength: 0.4,
    rig: Rig.Body,
  });
}

export function buildDiner(rng: Rng): StationModel {
  const parts = new Parts();
  const glows: Glow[] = [];
  addRing(parts);
  addHub(parts);
  addSign(parts, glows);
  addSaucers(parts, rng);
  addDock(parts, glows);
  return {
    parts,
    glows,
    mat: [
      Math.sin(TUNING.armAngle) * TUNING.armReach,
      TUNING.armHeight + 0.03,
      Math.cos(TUNING.armAngle) * TUNING.armReach,
    ],
    lift: [0.64, 0.2],
    shift: -0.24,
    signAt: [0, 0.35, 0],
    rotorAt: [-0.42 * TUNING.signScale, 0],
    ringRate: 0.012,
    rotorRate: 0.22,
    sway: 0,
    lamp: { at: [0, 0.4, 0.25], onSign: true, color: COLORS.rose, reach: 0.42 },
  };
}
