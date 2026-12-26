import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import {
  armour,
  BILGE,
  blade,
  type Cover,
  DECK,
  Faces,
  FLANK,
  gallery,
  hull,
  KEEL,
  type Rib,
  rib,
  SHOULDER,
  type Tone,
  windows,
} from './armour';
import { clutter, type Paint, plating } from './hull';

/**
 * The ship the crew lives on, hard-edged: layers of flat armour over dark machinery, open decks full of light, guns and
 * masts. 400 m, one unit is 10 m, its nose toward -z. Three forms of it, of which one is chosen.
 */
export type Form = 'slab' | 'trident' | 'gunship';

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
}
interface Plan {
  color: string;
  bodies: Body[];
  /** Outline (x, z), thickness, where it is, and how far it hangs. There twice, left and right. */
  blades: { line: [number, number][]; thick: number; y: number; lean: number; x: number }[];
  /** Middle (x, y), half width, half height, and where the nozzle ends. */
  engines: [number, number, number, number, number][];
  /** Lines of light: middle, half length along x, y and z. */
  lines: [number, number, number, number, number, number][];
  masts: [number, number, number, number][];
  /** Guns: where, how large, and which way is up. There twice unless in the middle. */
  guns: [number, number, number, number, 1 | -1][];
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

const PLANS: Record<Form, Plan> = {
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

export function warship(
  form: Form,
  torn: [number, number, number, number][] = [],
  engines = 1,
): Group {
  const plan = PLANS[form];
  const ship = new Group();
  const rng = makeRng(derive(0, `warship-${form}`));
  const base: Paint = {
    ...{ color: plan.color, cell: 1.5, fine: 0.8, seam: 0.45, windows: 0, torn },
    ...{ wear: 0.3, neat: 1, rough: 0.33, metal: 0.7 },
  };
  const shell = plating(base);
  shell.vertexColors = true;
  const under = plating({ ...base, color: '#1d2026', rough: 0.45, seam: 1, cell: 0.5 });
  const frame = plating({ ...base, color: '#3c4148', cell: 0.5 });
  const small = plating({ color: '#4d535c', cell: 0.3, wear: 0.3, neat: 0.5, metal: 0.7, torn });
  const add = (g: BufferGeometry, m: Material) => {
    const mesh = new Mesh(g, m);
    ship.add(mesh);
    return mesh;
  };
  const lit = (r: number, g: number, b: number, k = 1) =>
    new MeshBasicMaterial({ color: new Color(r * k, g * k, b * k) });
  const sides = (x: number) => (x === 0 ? [0] : [-1, 1]);

  const spots: { at: Vector3; way: Vector3 }[] = [];
  for (const b of plan.bodies) {
    const [bare, slabs, decks] = [hull(b.ribs), new Faces(), new Faces()];
    for (const c of b.covers ?? []) armour(b.ribs, c, rng, slabs);
    for (const [i, j, strip, many, deep] of b.decks ?? [])
      gallery(b.ribs, [i, j], strip, many, deep, decks);
    const own = (b.lights ?? []).flatMap(([i, j, strip, rows, share]) => {
      const inDecks = (b.decks ?? []).some(([, , k]) => k === strip);
      return windows(b.ribs, [i, j], strip, rows, share, inDecks ? 0.02 : 0.2, rng);
    });
    const [x, y] = b.at ?? [0, 0];
    for (const side of sides(x)) {
      const put = (f: Faces, m: Material) => add(f.done().translate(side * x, y, 0), m);
      const skin = bare.done().translate(side * x, y, 0);
      skin.deleteAttribute('color');
      add(skin, under);
      ship.add(clutter(skin, small, rng, b.clutter ?? 500, 0.11));
      put(slabs, shell);
      put(decks, frame);
      for (const { at, way } of own)
        for (const s of [-1, 1])
          spots.push({
            at: new Vector3(s * at.x + side * x, at.y + y, at.z),
            way: new Vector3(s * way.x, way.y, way.z),
          });
    }
  }
  // Every window is a small pane that shines, some dim, a few cool.
  const panes = new InstancedMesh(
    new BoxGeometry(0.055, 0.075, 0.03),
    new MeshBasicMaterial(),
    Math.max(1, spots.length),
  );
  const [place, look, up] = [new Matrix4(), new Matrix4(), new Vector3(0, 1, 0)];
  spots.forEach(({ at, way }, i) => {
    look.lookAt(way, new Vector3(), Math.abs(way.y) > 0.98 ? new Vector3(0, 0, 1) : up);
    panes.setMatrixAt(i, place.copy(look).setPosition(at));
    const k = rng.range(0.5, 1.5);
    const c = rng.float() < 0.12 ? new Color(1.6, 2.6, 3.8) : new Color(4.6, 3.0, 1.5);
    panes.setColorAt(i, c.multiplyScalar(k));
  });
  panes.userData.isLight = true;
  ship.add(panes);

  for (const b of plan.blades) {
    const one = new Faces(false);
    blade(b.line, b.thick, b.thick * 0.3, one);
    for (const side of [-1, 1]) {
      const g = one.done().rotateZ(b.lean).translate(b.x, b.y, 0);
      if (side < 0) flip(g.scale(-1, 1, 1));
      add(g, shell);
      ship.add(clutter(g, shell, rng, 60, 0.12));
    }
  }

  // Guns: a turning base, a sloped house, two barrels.
  for (const [x, y, z, k, way] of plan.guns)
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
  for (const [x, y, w, h, end] of plan.engines)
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
