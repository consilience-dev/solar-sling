import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import {
  armour,
  BILGE,
  blade,
  type Cover,
  crust,
  DECK,
  Faces,
  FLANK,
  gallery,
  hull,
  KEEL,
  type Rib,
  rib,
  SHOULDER,
  strut,
  type Tone,
  windows,
} from './armour';
import { patch } from './develop';
import { dock, edges, engine, type Lamp, pods } from './fittings';
import { clutter, type Mark, NICER, type Paint, plating, type Sheen } from './hull';
import { HULLS, KIND } from './look';
import { onStrip, Skin, sectionAt, shell as smooth } from './shell';

/**
 * The ship the crew lives on, hard-edged: layers of flat armour over dark machinery, open decks full of light, guns and
 * masts. 400 m, one unit is 10 m, its nose toward -z. `home` is the chosen form,
 * the others are kept for other ships.
 */
export type Form = 'home' | 'slab' | 'trident' | 'gunship';

interface Body {
  ribs: Rib[];
  covers?: Cover[];
  /** Beside the middle: there twice, left and right. */
  at?: readonly [number, number];
  /** Open decks: which ribs, which strip, how many decks, how deep. */
  decks?: (readonly [number, number, number, number, number])[];
  /** Lit windows: which ribs, which strip, rows, and how many of the places have some. */
  lights?: (readonly [number, number, number, number, number])[];
  clutter?: number;
  /** Small houses and machinery: which ribs, which strip, how many for each unit of length, how large. */
  crust?: (readonly [number, number, number, number, number])[];
  /** An open hangar in the flanks: its middle (z, y), length, height, and half width of the hall. */
  hangar?: [number, number, number, number, number];
}
interface Plan {
  /** Nothing is there twice: each half of a hull is plated on its own, and every place is given as it is. */
  lopsided?: boolean;
  color: string;
  bodies: Body[];
  /** Outline (x, z), thickness, where it is, and how far it hangs. There twice, left and right. */
  blades: {
    line: [number, number][];
    thick: number;
    y: number;
    lean: number;
    x: number;
    side?: -1 | 1;
  }[];
  /** Middle (x, y), half width, half height, and where the nozzle ends. */
  engines: [number, number, number, number, number][];
  /** Lines of light: middle, half length along x, y and z. */
  lines: [number, number, number, number, number, number][];
  masts: [number, number, number, number][];
  /** Guns: where, how large, and which way is up. There twice unless in the middle. */
  guns: [number, number, number, number, 1 | -1][];
  /** Bars from one place to another, and how thick. */
  struts?: [readonly [number, number, number], readonly [number, number, number], number][];
  /** Dishes: where, how large, how far each turns and tips. */
  dishes?: [number, number, number, number, number, number][];
}

const outer = [DECK, SHOULDER, FLANK, BILGE, KEEL] as const;
/** Two layers: large slabs, and smaller ones here and there on top of them. */
const plates = (
  from: number,
  to: number,
  long: number,
  strips: readonly number[] = outer,
  more: Partial<Cover> = {},
): Cover[] => [
  {
    ...{ from, to, long, strips, gap: 0.06, thick: [0.07, 0.17], bevel: 0.035 },
    ...{ open: 0.05, lean: 0.3, split: 0.6, ...more },
  },
  {
    ...{ from, to, long: long * 0.42, strips, gap: 0.1, thick: [0.03, 0.09], bevel: 0.02 },
    ...{ open: 0.66, lean: 0.1, split: 0.75, lift: 0.14, ...more, accent: [0, 1, 1, 1] },
  },
];
const TEAL: Tone = [0.1, 0.3, 0.5];
const RUST: Tone = [1.25, 0.36, 0.12];
const COAL: Tone = 0.24;

/** What the new hulls are made of, by the numbers in look.ts. */
const BASE = ['#3f4247', '#a2a4a7', '#a3a19d', '#98a1ad', '#222427', '#8f8b85'] as const;
/** What is on the new hulls to measure them by. Bodies by their place in the plan, `side` as it is on the ship. */
const FITTED = {
  /** Satin: glazed shielding with metal in it, and polished paint. Its small things are this much smaller. */
  sheen: [0.28, 0.32, 0.55, 0.25] as Sheen,
  finer: 2,
  /** Its windows, against those before, and how far to each side of the old middle they stand. */
  window: { size: 0.5, apart: 0.032 },
  /** Body, side, strip, how far along and across, and how large. */
  docks: [
    [0, -1, SHOULDER, -9.0, 0.5, 0.2],
    [0, 1, SHOULDER, 5.6, 0.55, 0.24],
    [4, -1, SHOULDER, 9.4, 0.5, 0.22],
    [6, 1, SHOULDER, -3.6, 0.5, 0.17],
    [0, 1, KEEL, 2, 0.1, 0.3],
  ],
  pods: [
    [0, -1, SHOULDER, -3.6, -2.4, 0.72],
    [4, -1, SHOULDER, 10.6, 12.4, 0.74],
    [6, 1, SHOULDER, 9.4, 11.8, 0.74],
    [0, 1, SHOULDER, 6.6, 8.6, 0.8],
  ],
  rails: [
    [0, [-16, -13.6]],
    [0, [-6.4, -3.6]],
    [0, [2, 4]],
    [4, [-5.6, -2.4]],
    [4, [7, 9]],
    [6, [-12, -9.6]],
    [6, [0, 3.6]],
  ],
  /** Words: body, side, how far along and across, how high, and their row. */
  words: [
    [0, -1, -6.9, 0.5, 0.74, 0],
    [0, 1, -11.9, 0.5, 0.7, 0],
    [4, -1, -4.4, 0.5, 0.62, 0],
    [4, -1, 6.2, 0.45, 0.42, 1],
  ],
  /** Red on the left, green on the right, white at the stern. */
  beacons: [
    [-8.55, -1.75, 11.8, 4.5, 0.25, 0.15],
    [10.0, -1.2, 15, 0.3, 4.2, 0.9],
    [5.5, 3.4, 17.6, 4, 4, 4.4],
  ],
} as const;

const PLANS: Record<Form, Plan> = {
  // Three hulls that were never alike: a long one with the masts, the main one, and a short thick one with the hangar.
  home: {
    lopsided: true,
    color: '#9aa3af',
    bodies: [
      {
        ribs: [
          rib(-22, [0.35, 0.2], [0.75, 0.0, -0.2], [0.4, -0.4]),
          rib(-19.4, [0.6, 0.75], [1.35, 0.15, -0.25], [0.7, -0.7]),
          rib(-11, [0.75, 1.15], [1.75, 0.3, -0.35], [0.9, -1.0]),
          rib(-10.2, [0.75, 1.2], [1.35, 0.4, -0.45], [0.8, -1.0]),
          rib(-3, [0.85, 1.4], [1.5, 0.45, -0.5], [0.9, -1.15]),
          rib(-2, [0.9, 1.5], [2.1, 0.4, -0.45], [1.0, -1.25]),
          rib(9, [0.9, 1.6], [2.2, 0.45, -0.5], [1.1, -1.4]),
          rib(13.5, [0.7, 1.3], [1.6, 0.4, -0.4], [0.8, -1.1]),
          rib(16.5, [0.5, 0.9], [1.1, 0.3, -0.3], [0.6, -0.8]),
        ],
        covers: plates(0, 8, 1.8, [DECK, SHOULDER, BILGE, KEEL], {
          closed: [DECK],
          open: 0.08,
          paint: (p) =>
            p.y > 0.2 && p.x > 0.5 && p.z > -9.6 && p.z < 3
              ? TEAL
              : p.y > 0.2 && p.x < -0.6 && ((p.z > -18 && p.z < -11.4) || (p.z > 4.4 && p.z < 8.6))
                ? TEAL
                : p.x < -0.6 && p.y > 0.2 && p.z > -1.6 && p.z < 1.2
                  ? COAL
                  : undefined,
        }),
        decks: [[0, 8, FLANK, 2, 0.16]],
        lights: [
          [0, 8, FLANK, 2, 0.6],
          [2, 7, SHOULDER, 3, 0.12],
        ],
        crust: [
          [2, 5, DECK, 2.2, 0.3],
          [5, 8, DECK, 5, 0.36],
          [5, 7, SHOULDER, 2.4, 0.3],
          [1, 3, SHOULDER, 0.8, 0.26],
          [0, 8, BILGE, 1.6, 0.34],
        ],
        clutter: 1800,
      },
      {
        // The bridge, off the middle.
        at: [0.34, 0],
        ribs: [
          rib(-1.2, [0.3, 1.5], [0.45, 1.45, 1.4], [0.4, 1.2]),
          rib(0, [0.5, 2.3], [0.8, 1.9, 1.6], [0.8, 1.2]),
          rib(4.6, [0.5, 2.4], [0.8, 2.0, 1.6], [0.8, 1.2]),
          rib(6.4, [0.3, 1.7], [0.5, 1.6, 1.5], [0.5, 1.2]),
        ],
        covers: plates(0, 3, 0.8, outer, { open: 0.02, thick: [0.04, 0.12] }),
        lights: [[0, 3, SHOULDER, 2, 0.7]],
        crust: [[0, 3, DECK, 5, 0.22]],
      },
      {
        // A taller block behind it, on the other side.
        at: [-0.5, 0],
        ribs: [
          rib(5.2, [0.25, 2.0], [0.4, 1.9, 1.7], [0.4, 1.3]),
          rib(5.7, [0.38, 3.0], [0.55, 2.7, 2.1], [0.6, 1.3]),
          rib(7.6, [0.38, 3.1], [0.55, 2.75, 2.1], [0.6, 1.3]),
          rib(8.8, [0.25, 1.9], [0.45, 1.8, 1.7], [0.5, 1.3]),
        ],
        covers: plates(0, 3, 0.6, outer, { open: 0.04, thick: [0.04, 0.12] }),
        lights: [[0, 3, SHOULDER, 4, 0.6]],
        crust: [[0, 3, DECK, 6, 0.18]],
      },
      {
        at: [0.42, 0],
        ribs: [
          rib(8.6, [0.3, 1.8], [0.5, 1.7, 1.6], [0.5, 1.2]),
          rib(9, [0.4, 2.2], [0.62, 2.0, 1.7], [0.66, 1.2]),
          rib(12, [0.35, 2.1], [0.55, 1.9, 1.6], [0.6, 1.0]),
          rib(12.8, [0.25, 1.5], [0.4, 1.4, 1.3], [0.4, 0.9]),
        ],
        covers: plates(0, 3, 0.7, outer, { open: 0.06, thick: [0.04, 0.12] }),
        lights: [[0, 3, SHOULDER, 2, 0.5]],
        crust: [[0, 3, DECK, 5, 0.2]],
      },
      {
        // The short thick hull, with the hangar.
        at: [-4.35, -0.5],
        hangar: [2.9, -0.05, 4.4, 0.95, 1.8],
        ribs: [
          rib(-9.4, [0.4, 0.3], [0.8, 0.0, -0.3], [0.4, -0.5]),
          rib(-7.2, [0.75, 0.85], [1.5, 0.3, -0.5], [0.8, -0.9]),
          rib(-0.6, [0.9, 1.1], [1.7, 0.45, -0.6], [0.95, -1.1]),
          rib(0.2, [1.0, 1.25], [2.05, 0.6, -0.7], [1.1, -1.25]),
          rib(5.6, [1.05, 1.35], [2.1, 0.6, -0.7], [1.15, -1.3]),
          rib(6.4, [0.9, 1.15], [1.6, 0.5, -0.6], [1.0, -1.15]),
          rib(12.6, [1.0, 1.25], [1.9, 0.5, -0.6], [1.1, -1.2]),
          rib(15, [0.8, 0.9], [1.4, 0.4, -0.45], [0.9, -0.9]),
        ],
        covers: [
          ...plates(0, 7, 1.7, [DECK, SHOULDER, BILGE, KEEL], {
            open: 0.08,
            paint: (p) =>
              p.z > 0.4 && p.z < 5.4 && p.y > 0.5 && p.x < -0.9
                ? RUST
                : p.z > -6.6 && p.z < -2 && p.y > 0.5
                  ? COAL
                  : undefined,
          }),
        ],
        decks: [
          [0, 3, FLANK, 3, 0.16],
          [4, 7, FLANK, 3, 0.16],
        ],
        lights: [
          [0, 3, FLANK, 3, 0.5],
          [4, 7, FLANK, 3, 0.55],
        ],
        crust: [
          [1, 7, DECK, 3.4, 0.34],
          [4, 6, SHOULDER, 2, 0.28],
          [1, 7, BILGE, 1.4, 0.32],
        ],
        clutter: 1500,
      },
      {
        at: [-4.7, -0.5],
        ribs: [
          rib(7.4, [0.3, 1.5], [0.5, 1.4, 1.3], [0.5, 1.0]),
          rib(7.9, [0.45, 2.0], [0.7, 1.7, 1.4], [0.7, 1.0]),
          rib(11, [0.45, 2.1], [0.7, 1.8, 1.4], [0.7, 1.0]),
          rib(11.8, [0.3, 1.5], [0.5, 1.4, 1.3], [0.5, 1.0]),
        ],
        covers: plates(0, 3, 0.7, outer, { open: 0.05, thick: [0.04, 0.12] }),
        lights: [[0, 3, SHOULDER, 2, 0.6]],
        crust: [[0, 3, DECK, 5, 0.2]],
      },
      {
        // The long thin hull.
        at: [3.9, -0.2],
        ribs: [
          rib(-18.4, [0.12, 0.1], [0.24, 0.0, -0.1], [0.12, -0.18]),
          rib(-14.6, [0.4, 0.42], [0.85, 0.1, -0.15], [0.45, -0.38]),
          rib(-6, [0.55, 0.7], [1.15, 0.2, -0.25], [0.62, -0.6]),
          rib(-5.4, [0.5, 0.65], [0.8, 0.25, -0.28], [0.55, -0.6]),
          rib(-1.4, [0.55, 0.75], [0.9, 0.3, -0.3], [0.6, -0.68]),
          rib(-0.6, [0.7, 0.9], [1.5, 0.28, -0.32], [0.85, -0.8]),
          rib(4.6, [0.75, 1.0], [1.55, 0.3, -0.35], [0.9, -0.9]),
          rib(5.2, [0.6, 0.85], [1.05, 0.35, -0.38], [0.75, -0.8]),
          rib(8, [0.65, 0.9], [1.1, 0.35, -0.38], [0.75, -0.82]),
          rib(8.8, [0.85, 1.1], [1.75, 0.35, -0.4], [0.95, -1.0]),
          rib(14.4, [0.7, 0.85], [1.35, 0.3, -0.35], [0.8, -0.8]),
        ],
        covers: plates(0, 10, 1.7, [DECK, SHOULDER, BILGE, KEEL], {
          open: 0.08,
          paint: (p) =>
            p.y > 0.42 && Math.abs(p.x) < 0.7 && p.z > -14 && p.z < -6
              ? TEAL
              : p.x > 0.8 && p.z > -0.4 && p.z < 4.4 && p.y > 0.3
                ? COAL
                : undefined,
        }),
        decks: [[0, 10, FLANK, 2, 0.14]],
        lights: [[0, 10, FLANK, 2, 0.5]],
        crust: [
          [2, 10, DECK, 2.8, 0.28],
          [4, 9, SHOULDER, 1.4, 0.24],
          [1, 10, BILGE, 1.2, 0.28],
        ],
        clutter: 1500,
      },
    ],
    blades: [
      {
        line: [
          [0, -7.6],
          [0, -5],
          [3.2, -3.6],
          [3.2, -6],
        ],
        thick: 0.5,
        y: -0.1,
        lean: -0.08,
        x: 0.8,
        side: 1,
      },
      {
        line: [
          [0, -4.6],
          [0, -2.4],
          [3, -1.4],
          [3, -3.8],
        ],
        thick: 0.6,
        y: -0.2,
        lean: -0.1,
        x: 1,
        side: -1,
      },
      {
        line: [
          [0, 4],
          [0, 9.6],
          [3, 11],
          [3, 5],
        ],
        thick: 0.6,
        y: -0.05,
        lean: -0.06,
        x: 1.2,
        side: 1,
      },
      {
        line: [
          [0, 6.6],
          [0, 11.4],
          [2.6, 11.4],
          [2.6, 7.6],
        ],
        thick: 0.8,
        y: -0.1,
        lean: -0.12,
        x: 1.4,
        side: -1,
      },
      // One great radiator on the thin side, two short thick ones on the other.
      {
        line: [
          [0, 0.4],
          [0, 12.4],
          [4.2, 17.2],
          [5.2, 17.2],
          [5.2, 12.6],
        ],
        thick: 0.4,
        y: -0.2,
        lean: -0.2,
        x: 4.9,
        side: 1,
      },
      {
        line: [
          [0, 7],
          [0, 10.4],
          [2.2, 12.2],
          [2.7, 12.2],
          [2.7, 9.4],
        ],
        thick: 0.5,
        y: -0.6,
        lean: -0.42,
        x: 5.9,
        side: -1,
      },
      {
        line: [
          [0, 11],
          [0, 14],
          [1.9, 16.2],
          [2.4, 16.2],
          [2.4, 13.8],
        ],
        thick: 0.5,
        y: -0.6,
        lean: -0.42,
        x: 5.6,
        side: -1,
      },
      // One tall fin.
      {
        line: [
          [0, 9.4],
          [0, 14],
          [2.6, 18.6],
          [3.2, 18.6],
          [3.2, 16.2],
        ],
        thick: 0.3,
        y: 0.4,
        lean: 1.15,
        x: 4.2,
        side: 1,
      },
      {
        line: [
          [0, 12.2],
          [0, 14.6],
          [1.1, 16.4],
          [1.5, 16.4],
          [1.5, 15.2],
        ],
        thick: 0.3,
        y: 0.3,
        lean: 1.3,
        x: 4.4,
        side: -1,
      },
    ],
    engines: [
      [0, 0.0, 0.85, 0.65, 18.2],
      [-3.7, -0.55, 0.62, 0.8, 17.4],
      [-5.05, -0.2, 0.5, 0.42, 16.6],
      [-5.05, -1.05, 0.5, 0.36, 16.6],
      [3.9, -0.2, 0.95, 0.62, 16.8],
    ],
    lines: [
      [0.34, 2.02, -0.42, 0.34, 0.035, 0.05],
      [-0.5, 2.5, 5.36, 0.24, 0.03, 0.05],
      [0, -0.08, -22.03, 0.4, 0.03, 0.05],
      [-4.35, -0.62, -9.43, 0.5, 0.03, 0.05],
    ],
    masts: [
      [0.34, 2.4, 3, 2.4],
      [0.6, 2.4, 3.6, 1.2],
      [-0.5, 3.1, 6.4, 1.5],
      [-0.3, 3.1, 7, 0.8],
      [4.1, 0.7, 10.6, 2.6],
      [3.7, 0.8, 11.3, 1.5],
      [-4.5, 1.6, 10.2, 1.0],
    ],
    guns: [
      [0, 1.4, -6.6, 0.95, 1],
      [0, 1.1, -14, 0.7, 1],
      [-4.35, 0.62, -4, 1.0, 1],
      [-4.35, -1.7, 3, 0.9, -1],
      [3.9, 0.62, -3, 0.7, 1],
      [3.9, 0.85, 2.2, 0.85, 1],
      [3.9, -1.1, 11, 0.8, -1],
    ],
    struts: [
      // Trusses across the gaps, and a long boom at the bow of the thin hull.
      ...Array.from(
        { length: 9 },
        (_, i): [[number, number, number], [number, number, number], number] => [
          [1.4, 0.1, -2.2 + i * 0.7],
          [2.7, 0.0, -2.2 + (i + (i % 2 ? -1 : 1)) * 0.7],
          0.05,
        ],
      ),
      ...Array.from(
        { length: 7 },
        (_, i): [[number, number, number], [number, number, number], number] => [
          [-1.6, 0.25, 1 + i * 0.8],
          [-2.9, -0.2, 1 + (i + (i % 2 ? -1 : 1)) * 0.8],
          0.06,
        ],
      ),
      [[3.9, -0.22, -18.2], [3.9, -0.22, -23.4], 0.05],
      [[3.9, 0.1, -20.4], [3.9, -0.54, -20.4], 0.03],
      [[3.5, -0.22, -21.8], [4.3, -0.22, -21.8], 0.03],
      [[-5.4, 0.6, -5.6], [-6.6, 1.4, -7.4], 0.05],
    ],
    dishes: [
      [3.95, 1.35, 6.6, 0.95, 0.7, 0.9],
      [-5.0, 1.75, 6.9, 0.5, -0.8, 0.7],
      [-0.25, 1.75, 10.9, 0.45, 2.2, 0.6],
    ],
  },
  // One long pale slab with a stepped tower aft. Its armour hangs over dark open decks.
  slab: {
    color: '#b4bcc7',
    bodies: [
      {
        // The armour.
        ribs: [
          rib(-21, [0.9, 0.55], [1.5, 0.2, 0.0], [1.1, -0.15]),
          rib(-19.6, [1.05, 0.95], [2.1, 0.3, 0.0], [1.5, -0.2]),
          rib(-14, [1.2, 1.25], [2.5, 0.4, 0.05], [1.8, -0.2]),
          rib(-13.4, [1.2, 1.3], [2.05, 0.5, 0.1], [1.5, -0.2]),
          rib(-9.6, [1.2, 1.4], [2.15, 0.5, 0.1], [1.6, -0.2]),
          rib(-8.6, [1.3, 1.45], [2.8, 0.45, 0.05], [2.0, -0.2]),
          rib(-2, [1.4, 1.65], [3.0, 0.5, 0.1], [2.1, -0.2]),
          rib(-0.6, [1.5, 1.7], [4.1, 0.45, 0.05], [2.8, -0.25]),
          rib(6.5, [1.6, 1.85], [4.5, 0.45, 0.05], [3.0, -0.25]),
          rib(7.4, [1.6, 1.85], [3.7, 0.5, 0.05], [2.6, -0.25]),
          rib(10, [1.6, 1.85], [3.8, 0.5, 0.05], [2.7, -0.25]),
          rib(11, [1.6, 1.85], [4.7, 0.5, 0.0], [3.2, -0.25]),
          rib(16.4, [1.5, 1.7], [4.4, 0.45, 0.0], [3.0, -0.25]),
          rib(17.2, [1.2, 1.3], [3.4, 0.4, 0.0], [2.4, -0.2]),
        ],
        covers: plates(0, 13, 1.9, [DECK, SHOULDER, FLANK], {
          closed: [DECK, SHOULDER],
          paint: (p) => (Math.abs(p.x) < 0.42 && p.y > 0.6 && p.z < 1 ? COAL : undefined),
        }),
        lights: [[0, 13, FLANK, 1, 0.5]],
      },
      {
        // The decks below it.
        ribs: [
          rib(-19.8, [1.0, -0.1], [1.35, -0.2, -0.9], [0.7, -1.1]),
          rib(-14, [1.6, -0.1], [2.0, -0.2, -1.25], [1.1, -1.7]),
          rib(-9, [1.5, -0.1], [1.75, -0.2, -1.3], [1.0, -1.8]),
          rib(-1.4, [1.9, -0.1], [2.3, -0.2, -1.4], [1.3, -2.0]),
          rib(0, [2.4, -0.1], [3.2, -0.2, -1.5], [1.6, -2.2]),
          rib(15.6, [2.5, -0.1], [3.4, -0.2, -1.6], [1.7, -2.3]),
          rib(17.6, [1.9, -0.1], [2.5, -0.2, -1.3], [1.3, -1.8]),
        ],
        covers: plates(0, 6, 2.2, [BILGE, KEEL], { open: 0.12 }),
        decks: [[0, 6, FLANK, 4, 0.34]],
        lights: [
          [0, 6, FLANK, 4, 0.42],
          [0, 6, BILGE, 3, 0.1],
        ],
        clutter: 2200,
      },
      {
        // The tower, in steps.
        ribs: [
          rib(3.2, [0.7, 1.75], [1.0, 1.7, 1.6], [0.9, 1.4]),
          rib(4, [0.95, 2.5], [1.35, 2.2, 1.8], [1.3, 1.4]),
          rib(12.6, [0.95, 2.6], [1.35, 2.3, 1.8], [1.3, 1.4]),
          rib(13.8, [0.7, 1.9], [1.0, 1.8, 1.7], [0.9, 1.4]),
        ],
        covers: plates(0, 3, 1.3, outer, { open: 0.02 }),
        lights: [[0, 3, SHOULDER, 2, 0.5]],
      },
      {
        ribs: [
          rib(6.4, [0.45, 2.6], [0.6, 2.55, 2.5], [0.6, 2.3]),
          rib(7, [0.55, 3.4], [0.85, 3.05, 2.7], [0.85, 2.3]),
          rib(10.6, [0.55, 3.5], [0.85, 3.1, 2.7], [0.85, 2.3]),
          rib(11.4, [0.4, 2.7], [0.6, 2.65, 2.6], [0.6, 2.3]),
        ],
        covers: plates(0, 3, 0.9, outer, { open: 0.02, thick: [0.04, 0.1] }),
        lights: [[0, 3, SHOULDER, 3, 0.6]],
      },
      {
        ribs: [
          rib(7.6, [0.55, 3.75], [1.15, 3.7, 3.6], [0.5, 3.4]),
          rib(8.1, [0.6, 4.05], [1.3, 3.85, 3.65], [0.5, 3.4]),
          rib(9.4, [0.5, 4.05], [1.2, 3.85, 3.65], [0.5, 3.4]),
          rib(9.9, [0.4, 3.75], [0.8, 3.7, 3.6], [0.4, 3.4]),
        ],
        covers: plates(0, 3, 0.7, outer, { open: 0, thick: [0.03, 0.07] }),
      },
    ],
    blades: [],
    engines: [
      [1.05, 0.55, 0.8, 0.62, 18.9],
      [1.05, -1.0, 0.8, 0.62, 18.9],
      [3.0, 0.1, 0.7, 0.5, 18.3],
    ],
    lines: [
      [0, 3.93, 7.78, 0.5, 0.035, 0.05],
      [0, 0.35, -21.05, 0.7, 0.03, 0.05],
    ],
    masts: [
      [0, 4.1, 8.8, 2.6],
      [0.35, 4.1, 9.2, 1.4],
      [-0.4, 4.1, 9, 1.0],
      [0.5, 2.6, 12, 1.4],
    ],
    guns: [
      [0, 1.45, -11.4, 1.0, 1],
      [0, 1.6, -5.4, 1.15, 1],
      [2.7, 1.25, 1.6, 0.8, 1],
      [2.9, 1.3, 5, 0.8, 1],
      [3.0, 1.3, 13.6, 0.8, 1],
      [0, -1.95, -6, 0.9, -1],
    ],
  },
  // Three hulls side by side with gaps between them, joined by struts, the outer two with engines and guns.
  trident: {
    color: '#9aa3af',
    bodies: [
      {
        ribs: [
          rib(-22, [0.35, 0.2], [0.75, 0.0, -0.2], [0.4, -0.4]),
          rib(-19.4, [0.6, 0.75], [1.35, 0.15, -0.25], [0.7, -0.7]),
          rib(-11, [0.75, 1.15], [1.75, 0.3, -0.35], [0.9, -1.0]),
          rib(-10.2, [0.75, 1.2], [1.35, 0.4, -0.45], [0.8, -1.0]),
          rib(-3, [0.85, 1.4], [1.5, 0.45, -0.5], [0.9, -1.15]),
          rib(-2, [0.9, 1.5], [2.1, 0.4, -0.45], [1.0, -1.25]),
          rib(9, [0.9, 1.6], [2.2, 0.45, -0.5], [1.1, -1.4]),
          rib(13.5, [0.7, 1.3], [1.6, 0.4, -0.4], [0.8, -1.1]),
          rib(16.5, [0.5, 0.9], [1.1, 0.3, -0.3], [0.6, -0.8]),
        ],
        covers: plates(0, 8, 2, [DECK, SHOULDER, BILGE, KEEL], {
          closed: [DECK, SHOULDER],
          paint: (p) =>
            p.y > 0.2 && Math.abs(p.x) > 0.6 && p.z > -10 && p.z < 8 ? TEAL : undefined,
        }),
        decks: [[0, 8, FLANK, 2, 0.16]],
        lights: [
          [0, 8, FLANK, 2, 0.6],
          [2, 7, SHOULDER, 3, 0.12],
        ],
        clutter: 1800,
      },
      {
        ribs: [
          rib(-1.2, [0.3, 1.5], [0.45, 1.45, 1.4], [0.4, 1.2]),
          rib(0, [0.5, 2.3], [0.8, 1.9, 1.6], [0.8, 1.2]),
          rib(4.6, [0.5, 2.4], [0.8, 2.0, 1.6], [0.8, 1.2]),
          rib(6.4, [0.3, 1.7], [0.5, 1.6, 1.5], [0.5, 1.2]),
        ],
        covers: plates(0, 3, 0.9, outer, { open: 0.02, thick: [0.04, 0.1] }),
        lights: [[0, 3, SHOULDER, 2, 0.6]],
      },
      {
        at: [4.0, -0.35],
        ribs: [
          rib(-15.5, [0.15, 0.1], [0.3, 0.0, -0.1], [0.15, -0.2]),
          rib(-12.6, [0.45, 0.45], [0.95, 0.1, -0.15], [0.5, -0.4]),
          rib(-4, [0.6, 0.75], [1.25, 0.2, -0.25], [0.7, -0.65]),
          rib(-3.2, [0.6, 0.8], [1.0, 0.3, -0.3], [0.65, -0.7]),
          rib(1.4, [0.7, 0.95], [1.1, 0.35, -0.35], [0.75, -0.8]),
          rib(2.4, [0.8, 1.0], [1.7, 0.3, -0.35], [0.95, -0.9]),
          rib(12.4, [0.9, 1.15], [1.9, 0.35, -0.4], [1.0, -1.05]),
          rib(15.4, [0.7, 0.85], [1.4, 0.3, -0.35], [0.8, -0.8]),
        ],
        covers: plates(0, 7, 2, [DECK, SHOULDER, BILGE, KEEL], {
          paint: (p) =>
            p.y > 0.42 && Math.abs(p.x) < 0.75 && p.z > -12 && p.z < -4
              ? TEAL
              : p.z > 3 && p.z < 11 && Math.abs(p.x) > 0.9
                ? COAL
                : undefined,
        }),
        decks: [[0, 7, FLANK, 2, 0.14]],
        lights: [[0, 7, FLANK, 2, 0.5]],
        clutter: 1500,
      },
    ],
    blades: [
      {
        line: [
          [0, -7.6],
          [0, -5],
          [3.4, -3.6],
          [3.4, -6],
        ],
        thick: 0.5,
        y: -0.1,
        lean: -0.08,
        x: 0.8,
      },
      {
        line: [
          [0, 4],
          [0, 9.6],
          [3, 11],
          [3, 5],
        ],
        thick: 0.6,
        y: -0.05,
        lean: -0.08,
        x: 1.2,
      },
      {
        line: [
          [0, 2.8],
          [0, 11.6],
          [3.4, 15.4],
          [4.2, 15.4],
          [4.2, 12.4],
        ],
        thick: 0.45,
        y: -0.4,
        lean: -0.3,
        x: 5.2,
      },
      {
        line: [
          [0, 9.6],
          [0, 14.4],
          [2, 18.4],
          [2.5, 18.4],
          [2.5, 16.4],
        ],
        thick: 0.3,
        y: 0.3,
        lean: 0.95,
        x: 4.6,
      },
    ],
    engines: [
      [0, 0.0, 0.85, 0.65, 18.2],
      [3.45, -0.35, 0.55, 0.62, 17.2],
      [4.65, -0.35, 0.55, 0.62, 17.2],
    ],
    lines: [
      [0, 2.02, -0.42, 0.34, 0.035, 0.05],
      [0, -0.08, -22.03, 0.4, 0.03, 0.05],
    ],
    masts: [
      [0, 2.4, 3, 2.2],
      [0.25, 2.4, 3.6, 1.2],
    ],
    guns: [
      [0, 1.4, -6.6, 0.95, 1],
      [4.0, 0.62, -1, 0.75, 1],
      [4.0, 0.8, 6, 0.9, 1],
      [4.0, 0.85, 10, 0.9, 1],
      [4.0, -1.25, 5, 0.8, -1],
    ],
  },
  // Blocks stacked behind each other round one great engine, with armoured boxes on its flanks. Close to The Expanse.
  gunship: {
    color: '#7d838c',
    bodies: [
      {
        ribs: [
          rib(-19, [0.7, 0.8], [1.2, 0.4, -0.4], [0.7, -0.8]),
          rib(-17.6, [0.9, 1.5], [2.0, 0.6, -0.6], [0.9, -1.3]),
          rib(-11.4, [1.4, 2.4], [3.0, 0.9, -0.9], [1.4, -2.1]),
          rib(-10.6, [1.3, 2.2], [2.5, 0.8, -0.8], [1.3, -1.9]),
        ],
        covers: plates(0, 3, 2, outer, {
          paint: (p) => (p.y > 0.9 && Math.abs(p.x) > 1 && p.z > -15.5 ? RUST : undefined),
        }),
        lights: [
          [1, 3, FLANK, 3, 0.45],
          [1, 3, SHOULDER, 4, 0.12],
        ],
      },
      {
        ribs: [
          rib(-10.8, [1.0, 1.7], [2.1, 0.7, -0.7], [1.0, -1.5]),
          rib(16.4, [1.4, 2.0], [2.6, 0.9, -0.9], [1.4, -1.8]),
        ],
        decks: [[0, 1, FLANK, 5, 0.3]],
        lights: [[0, 1, FLANK, 5, 0.35]],
        covers: plates(0, 1, 1.6, [SHOULDER, BILGE], { open: 0.35 }),
        clutter: 2400,
      },
      {
        ribs: [
          rib(-9.4, [1.4, 2.2], [2.6, 0.9, -0.9], [1.4, -2.0]),
          rib(-8.6, [1.7, 2.8], [3.4, 1.1, -1.0], [1.7, -2.5]),
          rib(-2.6, [1.8, 2.9], [3.6, 1.1, -1.0], [1.8, -2.6]),
          rib(-1.8, [1.4, 2.2], [2.7, 0.9, -0.9], [1.4, -2.0]),
        ],
        covers: plates(0, 3, 1.9, outer, {
          thick: [0.1, 0.24],
          paint: (p) => (Math.abs(p.y) < 1 && p.z > -5.4 ? RUST : undefined),
        }),
        lights: [
          [0, 3, SHOULDER, 4, 0.2],
          [0, 3, FLANK, 4, 0.3],
        ],
      },
      {
        ribs: [
          rib(0.2, [1.5, 2.3], [2.8, 0.9, -0.9], [1.5, -2.1]),
          rib(1.2, [2.0, 3.1], [4.0, 1.2, -1.1], [2.0, -2.8]),
          rib(8.4, [2.1, 3.3], [4.3, 1.2, -1.1], [2.1, -3.0]),
          rib(9.4, [1.6, 2.5], [3.0, 1.0, -0.9], [1.6, -2.2]),
        ],
        covers: plates(0, 3, 2, outer, {
          thick: [0.1, 0.26],
          paint: (p) => (p.y > 1.4 && p.z > 5.6 ? RUST : undefined),
        }),
        lights: [
          [0, 3, SHOULDER, 4, 0.2],
          [0, 3, FLANK, 4, 0.3],
        ],
      },
      {
        ribs: [
          rib(11, [1.6, 2.4], [3.0, 1.0, -1.0], [1.6, -2.2]),
          rib(12, [2.0, 3.0], [3.8, 1.2, -1.1], [2.0, -2.8]),
          rib(16, [1.9, 2.8], [3.6, 1.1, -1.1], [1.9, -2.6]),
          rib(17.2, [1.6, 2.1], [2.7, 0.9, -0.9], [1.6, -2.0]),
        ],
        covers: plates(0, 3, 1.6, outer, { thick: [0.1, 0.24] }),
        lights: [[0, 3, SHOULDER, 4, 0.12]],
      },
      {
        // Boxes on the flanks.
        at: [4.9, 0.05],
        ribs: [
          rib(-0.4, [0.35, 0.6], [0.7, 0.3, -0.3], [0.35, -0.6]),
          rib(0.8, [0.6, 1.1], [1.15, 0.5, -0.5], [0.6, -1.1]),
          rib(7, [0.6, 1.1], [1.15, 0.5, -0.5], [0.6, -1.1]),
          rib(8.6, [0.35, 0.6], [0.7, 0.3, -0.3], [0.35, -0.6]),
        ],
        covers: plates(0, 3, 1.5, outer),
        lights: [[0, 3, FLANK, 2, 0.5]],
      },
      {
        ribs: [
          rib(-6.8, [0.4, 2.8], [0.7, 2.75, 2.7], [0.7, 2.4]),
          rib(-6, [0.6, 3.7], [1.0, 3.3, 2.9], [1.0, 2.4]),
          rib(-3.8, [0.6, 3.8], [1.0, 3.3, 2.9], [1.0, 2.4]),
          rib(-3, [0.4, 3.0], [0.7, 2.95, 2.9], [0.7, 2.4]),
        ],
        covers: plates(0, 3, 0.9, outer, { open: 0.02, thick: [0.04, 0.1] }),
        lights: [[0, 3, SHOULDER, 3, 0.5]],
      },
    ],
    blades: [
      {
        line: [
          [0, 12],
          [0, 16.6],
          [2.4, 18],
          [3, 18],
          [3, 14.6],
        ],
        thick: 0.4,
        y: 0.9,
        lean: 0.5,
        x: 3.2,
      },
      {
        line: [
          [0, 12],
          [0, 16.6],
          [2.4, 18],
          [3, 18],
          [3, 14.6],
        ],
        thick: 0.4,
        y: -0.9,
        lean: -0.5,
        x: 3.2,
      },
    ],
    engines: [
      [0, 0.05, 1.9, 1.75, 20.4],
      [2.7, 0, 0.45, 0.6, 18.2],
    ],
    lines: [
      [0, 3.5, -6.16, 0.44, 0.04, 0.05],
      [0, 0.1, -19.03, 0.6, 0.03, 0.05],
    ],
    masts: [
      [0.2, 3.8, -5, 2.2],
      [-0.3, 3.8, -4.6, 1.4],
    ],
    guns: [
      [0, 2.4, -9.95, 0.9, 1],
      [0, 3.35, 3.6, 1.1, 1],
      [4.9, 1.2, 3.8, 0.85, 1],
      [4.9, -1.1, 3.8, 0.85, -1],
      [0, -2.7, -5.6, 1.0, -1],
      [0, 3.15, 14, 1.0, 1],
    ],
  },
};

/** What a window shows, from the top down: middle, height and width of each strip, and its share of the window's light. */
const ROOMS = [
  { y: 0.029, high: 0.013, wide: 0.055, light: 2.4 },
  { y: 0.0065, high: 0.03, wide: 0.055, light: 1.15 },
  { y: -0.0235, high: 0.028, wide: 0.055, light: 0.5 },
];
/** A whole window. Its strips and its frame go dark, turn red and break off together. */
const WINDOW = new Vector3(0.055, 0.075, 0.03);
const FRAME = [0.067, 0.089, 0.022] as const;

export function warship(
  form: Form,
  torn: [number, number, number, number][] = [],
  engines = 1,
  hasGuns = true,
): Group {
  const plan = PLANS[form];
  const ship = new Group();
  const rng = makeRng(derive(0, `warship-${form}`));
  const base: Paint = {
    ...{ color: plan.color, cell: 1.5, fine: 0.8, seam: 0.45, windows: 0, torn },
    ...{ wear: 0.3, neat: 1, rough: 0.33, metal: 0.7, detail: 1 },
  };
  // The other forms keep their hard edges.
  const isNew = HULLS && form === 'home';
  const written: Mark[] = FITTED.words.map(([body, side, z, v, high, row]) => {
    const { at: on, down } = onStrip(plan.bodies[isNew ? body : 0]!.ribs, SHOULDER, z, v);
    const [x, y] = plan.bodies[isNew ? body : 0]!.at ?? [0, 0];
    return {
      at: new Vector3(side * on.x + x, on.y + y, z),
      up: new Vector3(-side * down.x, -down.y, 0),
      ...{ high, row, way: side < 0 ? 1 : -1 },
    };
  });
  const skin = { base: BASE, scale: 1, marks: written, sheen: FITTED.sheen, finer: FITTED.finer };
  const shell = plating(isNew ? { ...base, neat: 0, skin } : base);
  shell.vertexColors = true;
  const dim: Paint = { ...base, color: '#1d2026', rough: 0.45, seam: 1, cell: 0.5 };
  const under = plating(dim);
  const frame = plating({ ...base, color: '#3c4148', cell: 0.5 });
  const dish = plating({ ...base, cell: 0.6 });
  dish.side = DoubleSide;
  const small = plating({ color: '#4d535c', cell: 0.3, wear: 0.3, neat: 0.5, metal: 0.7, torn });
  const add = (g: BufferGeometry, m: Material | Material[]) => {
    const mesh = new Mesh(g, m);
    ship.add(mesh);
    return mesh;
  };
  const lit = (r: number, g: number, b: number, k = 1) =>
    new MeshBasicMaterial({ color: new Color(r * k, g * k, b * k) });
  const sides = (x: number) => (plan.lopsided ? [1] : x === 0 ? [0] : [-1, 1]);

  const spots: { at: Vector3; way: Vector3 }[] = [];
  const { lopsided } = plan;
  const [metal, fires, thinBars] = [new Skin(), new Skin(), new Faces(false)];
  const beads: Lamp[] = [];
  for (const [index, b] of plan.bodies.entries()) {
    const [x, y] = b.at ?? [0, 0];
    const h = b.hangar;
    const below = h
      ? plating({
          ...dim,
          cell: 1.5,
          fine: 0.25,
          door: [h[0], h[1] + y, h[2] / 2, h[3] / 2],
          trim: '#5c4334',
        })
      : under;
    const bare = hull(b.ribs);
    for (const half of lopsided ? ([false, 'left'] as const) : [true]) {
      const [slabs, decks] = [new Faces(half), new Faces(half)];
      const large = b.ribs.at(-1)!.z - b.ribs[0]!.z > 12;
      if (isNew) {
        const [side, plates] = [half === 'left' ? -1 : 1, new Skin()] as const;
        const { from, to, strips, paint } = b.covers![0]!;
        smooth(b.ribs, { from, to, strips, paint, small: large ? 1 : 0.42 }, rng, side, plates);
        const own: Lamp[] = [];
        for (const [k, s, strip, z, v, r] of FITTED.docks) {
          if (k !== index || s !== side) continue;
          const { at: on, out } = onStrip(b.ribs, strip, z, v);
          dock(on.addScaledVector(out, 0.1), out, r, plates, own);
        }
        for (const [k, s, strip, z0, z1, v] of FITTED.pods)
          if (k === index && s === side) pods(b.ribs, strip, [z0, z1], v, plates);
        const rails = new Faces(half);
        const spans = FITTED.rails.filter(([k]) => k === index).map(([, q]) => q);
        if (large) edges(b.ribs, spans, rails, own);
        add(plates.done(side < 0).translate(x, y, 0), shell);
        if (spans.length > 0)
          add(rails.done().translate(x, y, 0), shell).userData.kind = KIND.titanium;
        for (const { at: on, ...rest } of own)
          beads.push({ ...rest, at: new Vector3(side * on.x + x, on.y + y, on.z) });
      } else for (const c of b.covers ?? []) armour(b.ribs, c, rng, slabs);
      // Nothing stands on the large smooth plates: machinery keeps to the back and the belly.
      for (const [i, j, strip, many, size] of b.crust ?? [])
        if (isNew) {
          if (strip !== SHOULDER)
            crust(
              b.ribs,
              [i, j],
              strip,
              { many: many * (large ? 0.75 : 0.5), size: size * 0.72, lift: 0.04 },
              rng,
              slabs,
            );
        } else crust(b.ribs, [i, j], strip, { many, size, lift: 0.12 }, rng, slabs);
      for (const [i, j, strip, many, deep] of b.decks ?? [])
        gallery(b.ribs, [i, j], strip, many, deep, decks);
      const own = (b.lights ?? []).flatMap(([i, j, strip, rows, share]) => {
        const inDecks = (b.decks ?? []).some(([, , k]) => k === strip);
        return windows(b.ribs, [i, j], strip, rows, share, inDecks ? 0.02 : 0.2, rng);
      });
      for (const side of sides(x)) {
        const put = (f: Faces, m: Material) => add(f.done().translate(side * x, y, 0), m);
        if (slabs.size > 0) put(slabs, shell);
        put(decks, frame);
        for (const { at, way } of own)
          for (const s of half === true ? [-1, 1] : [half ? -1 : 1])
            spots.push({
              at: new Vector3(s * at.x + side * x, at.y + y, at.z),
              way: new Vector3(s * way.x, way.y, way.z),
            });
      }
    }
    for (const side of sides(x)) {
      const skin = bare.done().translate(side * x, y, 0);
      skin.deleteAttribute('color');
      add(skin, below);
      // Boxes that stood on the plates would break their sweep: they stay in the open decks.
      const inFlank = (p: Vector3, mid: number) => {
        const { w, hi, lo } = sectionAt(b.ribs, p.z);
        return Math.abs(p.x - mid) > w - 0.02 && p.y - y < hi - 0.03 && p.y - y > lo + 0.03 ? 1 : 0;
      };
      const free = (p: Vector3) =>
        h && Math.abs(p.z - h[0]) < h[2] / 2 + 0.2 && Math.abs(p.y - y - h[1]) < h[3] / 2 + 0.2
          ? 0
          : isNew
            ? inFlank(p, x)
            : 1;
      ship.add(clutter(skin, small, rng, b.clutter ?? 500, 0.11, free));
    }
    if (h) hangar(add, h, [x, y]);
  }
  // Every window is a small pane that shines, some dim, a few cool.
  // Behind each one sees a room: its lamp under the ceiling, a lit wall, dark below. A frame holds the glass.
  const rows = NICER ? ROOMS : [{ y: 0, high: 0.075, wide: 0.055, light: 1 }];
  // In the new look each window is two that are half as large: small windows make a large ship.
  if (isNew) {
    // None under a docking ring or a word.
    const taken = [
      ...FITTED.docks.map(([k, s, strip, z, v, r]) => {
        const { at } = onStrip(plan.bodies[k]!.ribs, strip, z, v);
        const [x, y] = plan.bodies[k]!.at ?? [0, 0];
        return { at: new Vector3(s * at.x + x, at.y + y, z), high: r * 1.5, long: r * 1.5 };
      }),
      ...written.map(({ at, high }) => ({ at, high: high * 0.75, long: high * 2.4 })),
    ];
    const isFree = (p: Vector3) =>
      taken.every(
        ({ at, high, long }) =>
          Math.abs(p.z - at.z) > long || Math.hypot(p.x - at.x, p.y - at.y) > high,
      );
    for (const { at, way } of spots.splice(0)) {
      if (!isFree(at)) continue;
      const run = new Vector3(0, 1, 0).cross(way).normalize();
      for (const k of [-1, 1])
        spots.push({ at: at.clone().addScaledVector(run, k * FITTED.window.apart), way });
    }
  }
  const layers = rows.map(({ y, wide, high }) => {
    const panes = new InstancedMesh(
      new BoxGeometry(wide, high, 0.03),
      new MeshBasicMaterial(),
      Math.max(1, spots.length),
    );
    panes.userData.isLight = true;
    if (NICER) panes.userData.partOf = { size: WINDOW, y };
    ship.add(panes);
    return panes;
  });
  const holds = NICER
    ? new InstancedMesh(new BoxGeometry(...FRAME), under, Math.max(1, spots.length))
    : null;
  if (holds) {
    holds.userData.partOf = { size: WINDOW, y: 0 };
    ship.add(holds);
  }
  const [place, look, up] = [new Matrix4(), new Matrix4(), new Vector3(0, 1, 0)];
  const moved = new Matrix4();
  const half1 = new Vector3().setScalar(FITTED.window.size);
  spots.forEach(({ at, way }, i) => {
    look.lookAt(way, new Vector3(), Math.abs(way.y) > 0.98 ? new Vector3(0, 0, 1) : up);
    place.copy(look).setPosition(at);
    if (isNew) place.scale(half1);
    const k = rng.range(0.5, 1.5);
    const c = rng.float() < 0.12 ? new Color(1.6, 2.6, 3.8) : new Color(4.6, 3.0, 1.5);
    c.multiplyScalar(k);
    rows.forEach(({ y, light }, j) => {
      layers[j]!.setMatrixAt(i, moved.makeTranslation(0, y, 0).premultiply(place));
      layers[j]!.setColorAt(i, new Color().copy(c).multiplyScalar(light));
    });
    holds?.setMatrixAt(i, place);
  });

  for (const b of plan.blades) {
    const one = new Faces(false);
    blade(b.line, b.thick, b.thick * 0.3, one);
    for (const side of b.side ? [b.side] : [-1, 1]) {
      const g = one.done().rotateZ(b.lean).translate(b.x, b.y, 0);
      if (side < 0) flip(g.scale(-1, 1, 1));
      add(g, shell).userData.kind = KIND.ceramic;
      if (!isNew) ship.add(clutter(g, shell, rng, 60, 0.12));
    }
  }

  const bars = new Faces(false);
  for (const [a, b, r] of plan.struts ?? []) strut(new Vector3(...a), new Vector3(...b), r, bars);
  if (plan.struts) add(bars.done(), frame);
  for (const [x, y, z, r, turn, tip] of plan.dishes ?? []) {
    const line = [0.02, 0.35, 0.7, 1].map((k) => new Vector2(k * r, k * k * r * 0.34));
    const bowl = new LatheGeometry(
      [
        ...line,
        ...line
          .map((p) => p.clone())
          .reverse()
          .map((p) => p.setY(p.y - 0.03 * r)),
      ],
      48,
    );
    const g = bowl.toNonIndexed().rotateX(tip).rotateY(turn);
    g.computeVertexNormals();
    add(g.translate(x, y, z), dish);
    const horn = new Faces(false);
    const way = new Vector3(0, 0.55 * r, 0)
      .applyAxisAngle(new Vector3(1, 0, 0), tip)
      .applyAxisAngle(new Vector3(0, 1, 0), turn);
    const foot = new Vector3(x, y, z);
    strut(foot, foot.clone().add(way), 0.03, horn);
    strut(foot, foot.clone().add(new Vector3(0, -0.9 * r - 0.2, 0)), 0.07, horn);
    add(horn.done(), frame);
  }

  // Guns: a turning base, a sloped house, two barrels.
  for (const [x, y, z, k, way] of hasGuns ? plan.guns : [])
    for (const side of sides(x)) {
      const f = new Faces();
      hull(
        [
          rib(-0.5, [0.2, 0.26], [0.34, 0.16, 0.12], [0.34, 0.06]),
          rib(-0.2, [0.3, 0.42], [0.5, 0.24, 0.14], [0.5, 0.06]),
          rib(0.45, [0.3, 0.4], [0.5, 0.24, 0.14], [0.5, 0.06]),
          rib(0.6, [0.24, 0.26], [0.36, 0.2, 0.14], [0.36, 0.06]),
        ],
        f,
      );
      const set = (g: BufferGeometry, m: Material) => {
        g.scale(k, k, k);
        if (way < 0) g.rotateZ(Math.PI);
        add(g.translate(side * x, y, z), m);
      };
      set(f.done(), shell);
      set(new CylinderGeometry(0.5, 0.56, 0.2, 8).toNonIndexed(), frame);
      for (const b of [-0.16, 0.16]) {
        const barrel = new CylinderGeometry(0.035, 0.05, 1.5, 8).rotateX(-Math.PI / 2 + 0.06);
        set(barrel.translate(b, 0.27, -1.1).toNonIndexed(), frame);
      }
    }

  // Nozzles with cut corners, glowing deep inside.
  if (isNew) for (const e of plan.engines) engine(e, rng, metal, fires, thinBars);
  for (const [x, y, w, h, end] of isNew ? [] : plan.engines)
    for (const side of sides(x)) {
      const c = Math.min(w, h) * 0.5;
      const ring = (k: number, z: number) =>
        (
          [
            [w, h - c],
            [w - c, h],
            [-w + c, h],
            [-w, h - c],
            [-w, -h + c],
            [-w + c, -h],
            [w - c, -h],
            [w, -h + c],
          ] as const
        ).map(([px, py]) => new Vector3(side * x + px * k, y + py * k, z));
      const tube = (a: number, z0: number, b: number, z1: number, m: Material, inside = false) => {
        const f = new Faces(false);
        const [p, q] = [ring(a, z0), ring(b, z1)];
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          const out = p[i]!.clone()
            .add(p[j]!)
            .multiplyScalar(0.5)
            .sub(new Vector3(side * x, y, z0));
          f.fan([p[i]!, p[j]!, q[j]!, q[i]!], inside ? out.negate() : out);
        }
        add(f.done(), m);
      };
      const l = Math.max(w, h);
      tube(0.72, end - 2.6 * l, 0.92, end - 1.5 * l, frame);
      tube(1.04, end - 1.5 * l, 1.04, end - 1.2 * l, shell);
      tube(0.92, end - 1.5 * l, 1.04, end - 1.5 * l - 0.001, shell);
      tube(0.94, end - 1.2 * l, 0.94, end - 0.6 * l, frame);
      tube(1.0, end - 0.6 * l, 0.96, end, shell);
      tube(0.96, end, 0.84, end - 0.04, shell);
      tube(0.84, end - 0.04, 0.6, end - 0.9 * l, under, true);
      const core = new Faces(false);
      core.fan(ring(0.7, end - 0.55 * l), new Vector3(0, 0, 1));
      add(core.done(), lit(2.6, 6, 11, engines)).userData.isLight = true;
    }
  if (isNew) {
    add(metal.done(), shell);
    add(thinBars.done(), shell).userData.kind = KIND.works;
    const inner = lit(1, 1, 1, engines);
    add(fires.done(), inner).userData.isLight = true;
    for (const [x, y, z, r, g, b] of FITTED.beacons)
      beads.push({ at: new Vector3(x, y, z), size: 0.03, color: [r, g, b] });
    for (const { at, size, color } of beads)
      add(
        new BoxGeometry(size * 2, size * 2, size * 2).translate(...at.toArray()),
        lit(...color),
      ).userData.isLight = true;
  }
  for (const [x, y, at, a, b, c] of plan.lines)
    add(new BoxGeometry(a * 2, b * 2, c * 2).translate(x, y, at), lit(4, 3, 1.7)).userData.isLight =
      true;
  for (const [x, y, at, l] of plan.masts)
    add(
      new CylinderGeometry(0.012, 0.05, l, 6).toNonIndexed().translate(x, y + l / 2 - 0.1, at),
      small,
    );
  return ship;
}

/** How the hall for the boats is fitted out. */
export const HALL = {
  /** How far in the back wall stands, as a share of half its width, and how many rows of lamps hang under the roof. */
  back: 0.72,
  lamps: 5,
  /** Paint: walls, floor, what is dark, marks on the floor, crates, the crane. */
  ...{ wall: '#8a8a88', floor: '#5a5c60', dark: '#24262a', mark: '#a8792c', crate: '#4c5a5e' },
  crane: '#9a5a22',
} as const;
/** A hall in a hull, open to the outside: a floor with marked places, a back wall with doors, a crane under its roof. */
function hangar(
  add: (g: BufferGeometry, m: Material | Material[]) => Mesh,
  [z, mid, long, high, half]: [number, number, number, number, number],
  [x, y]: readonly [number, number],
): void {
  const inside = patch(
    new MeshStandardMaterial({
      ...{ color: '#ffffff', roughness: 0.6, side: DoubleSide, vertexColors: true },
      ...{ emissive: '#c09a70', emissiveIntensity: 0.4 },
    }),
  );
  // Told from the outside in: 0 is the opening, `deep` the back wall.
  const inward = x > 0 ? -1 : 1;
  const deep = half * (1 + HALL.back);
  const tone = new Color();
  const box = (at: number[], size: number[], color: string, turn = 0) => {
    const g = new BoxGeometry(size[0], size[1], size[2]).rotateY(turn).toNonIndexed();
    tone.set(color);
    const n = g.getAttribute('position').count;
    const colors = Array.from({ length: n }, () => tone.toArray()).flat();
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const px = x + inward * (at[0]! - half);
    add(g.translate(px, y + mid + at[1]!, z + at[2]!), inside);
  };
  const [low, top, end] = [-high / 2, high / 2, long / 2];
  const { wall, floor, dark, mark, crate, crane } = HALL;
  box([deep / 2, low - 0.02, 0], [deep, 0.04, long], floor);
  box([deep / 2, top + 0.02, 0], [deep, 0.04, long], dark);
  for (const s of [-1, 1]) box([deep / 2, 0, s * (end + 0.02)], [deep, high, 0.04], wall);
  box([deep, 0, 0], [0.04, high, long], wall);
  for (let i = -1; i <= 1; i++) {
    // Doors in the back wall, their frames, and a marked place for a boat before each.
    const at = i * 1.25;
    box([deep - 0.03, low + 0.29, at], [0.04, 0.58, 0.94], dark);
    for (const s of [-1, 1]) {
      box([deep - 0.06, low + 0.31, at + s * 0.5], [0.08, 0.62, 0.05], mark);
      box([half * 0.75, low + 0.004, at + s * 0.52], [half * 1.3, 0.008, 0.025], mark);
      box([deep / 2, top - 0.05, at + s * 0.62], [deep, 0.09, 0.05], dark);
    }
  }
  for (const s of [-1, 1]) {
    // Ribs along the side walls, crates and drums against them.
    for (let k = 0; k < 4; k++) box([0.3 + k * 0.7, 0, s * (end - 0.03)], [0.07, high, 0.07], dark);
    box([deep - 0.35, low + 0.09, s * (end - 0.16)], [0.3, 0.18, 0.2], crate, 0.2 * s);
    box([deep - 0.4, low + 0.23, s * (end - 0.15)], [0.2, 0.1, 0.16], mark, -0.3 * s);
    box([deep - 0.85, low + 0.07, s * (end - 0.14)], [0.22, 0.14, 0.18], wall, -0.1 * s);
  }
  // The crane: a beam across on two rails, with its trolley and hook.
  box([half * 0.95, top - 0.11, 0], [0.1, 0.08, long * 0.98], crane);
  box([half * 0.95, top - 0.17, -0.62], [0.16, 0.07, 0.18], dark);
  box([half * 0.95, top - 0.3, -0.62], [0.012, 0.22, 0.012], dark);
  const lamp = new MeshBasicMaterial({ color: new Color(3.4, 2.7, 1.9) });
  for (let i = 0; i < HALL.lamps; i++)
    for (const k of [0.3, 0.75])
      add(
        new BoxGeometry(0.26, 0.02, 0.05).translate(
          x + inward * (deep * k - half),
          y + mid + top - 0.012,
          z + ((i + 0.5) / HALL.lamps - 0.5) * long,
        ),
        lamp,
      ).userData.isLight = true;
}
/** Turns the faces of a mirrored shape the right way round again. */
function flip(g: BufferGeometry): void {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 3) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
    p.setXYZ(i + 1, x, y, z);
  }
  g.computeVertexNormals();
}
