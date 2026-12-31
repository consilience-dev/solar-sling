import { Vector3 } from 'three';
import type { Rng } from '@/contracts/core-api';
import { type Faces, type Rib, SHOULDER, strut } from './armour';
import { KIND } from './look';
import { onStrip, type Skin } from './shell';

/** What makes a hull as large as it is: engines one can look into, docking rings, hatches for boats, rails, small lamps. */
const TUNING = {
  engine: {
    /** How round it is: 2 is an ellipse. */
    corner: 2.3,
    sides: 56,
    petals: 18,
    /** The inside, from the lip to the bottom: how deep and how wide, in shares of its size. Each step is a ring. */
    inside: [
      ...[
        [-0.03, 0.85],
        [-0.3, 0.78],
        [-0.315, 0.735],
        [-0.6, 0.675],
        [-0.615, 0.63],
      ],
      ...[
        [-0.92, 0.57],
        [-0.935, 0.525],
        [-1.3, 0.46],
      ],
    ] as [number, number][],
    /** Its light at the lip and at the bottom, and the colours of what glows and what is hottest. */
    dim: 0.035,
    glow: [0.62, 1.9, 5.2],
    hot: [5.5, 11.5, 19],
  },
  dock: { sides: 36, lamps: 4 },
  rail: { high: 0.055, thick: 0.0045, post: 0.24 },
  lamp: { size: 0.011, each: 1.7, color: [3.2, 2.7, 2.0] },
} as const;
type Three = readonly [number, number, number];
export interface Lamp {
  at: Vector3;
  size: number;
  color: Three;
}

/** An engine that ends at `end`, open toward +z: works, bands, a shield of petals, and a deep chamber with rings in it. */
export function engine(
  [x, y, w, h, end]: Three | readonly [number, number, number, number, number],
  rng: Rng,
  metal: Skin,
  fire: Skin,
  bars: Faces,
): void {
  const { corner, sides, petals, inside, dim, glow, hot } = TUNING.engine;
  const [wide, high] = [w, h] as [number, number];
  const l = Math.max(wide, high);
  const [at, way] = [new Vector3(x, y, end), new Vector3(0, 0, 1)];
  const lot = () => rng.float();
  const body = (
    line: readonly (readonly [number, number])[],
    kind: number,
    tone: number,
    more: { inside?: boolean; from?: number; to?: number; sides?: number } = {},
    skin?: (i: number, j: number) => readonly [number, number],
  ) =>
    metal.turned(
      line.map(([z, r]) => [z * l, r] as const),
      at,
      way,
      { lot: lot(), kind, tone },
      { sides, wide: [wide, high], corner, ...more, ...(skin ? { skin } : {}) },
    );
  const band = (z0: number, z1: number, r: number, round = 0.02): [number, number][] => [
    [z0, r - 0.09],
    [z0, r - round],
    [z0 + round * 0.3, r - round * 0.3],
    [z0 + round, r],
    [z1 - round, r],
    [z1 - round * 0.3, r - round * 0.3],
    [z1, r - round],
    [z1, r - 0.09],
  ];
  // Where it leaves the hull: a dark neck with pipes along it, then two bands that hold it.
  body(
    [
      [-2.7, 0.7],
      [-2.2, 0.8],
      [-1.5, 0.87],
      [-0.7, 0.9],
    ],
    KIND.works,
    0.8,
  );
  const pipes = 14;
  for (let i = 0; i < pipes; i++) {
    const a = ((i + 0.3 * rng.float()) / pipes) * Math.PI * 2;
    const spot = (z: number, r: number) =>
      new Vector3(x! + Math.cos(a) * r * wide, y! + Math.sin(a) * r * high, end! + z * l);
    const r = rng.range(0.012, 0.03) * l;
    strut(spot(-2.6, 0.76), spot(-1.55, 0.9), r, bars, rng.range(0.5, 1.6));
    strut(spot(-1.55, 0.9), spot(-1.0, 0.93), r, bars, rng.range(0.5, 1.6));
  }
  body(band(-1.98, -1.84, 0.9), KIND.titanium, 0.7);
  body(band(-1.6, -1.26, 1.0), KIND.ceramic, 0.9);
  body(band(-1.22, -1.14, 0.965), KIND.graphite, 1.6);
  body(band(-1.11, -1.02, 1.0), KIND.titanium, 0.8);
  // The heat shield: petals that lie side by side, every second one a little higher.
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    const half = Math.PI / petals;
    const up = i % 2 ? 0.016 : 0;
    const line = [
      ...[
        [-0.99, 0.92],
        [-0.985, 0.97],
        [-0.96, 0.985],
        [-0.5, 1.0],
        [-0.12, 0.975],
      ],
      ...[
        [-0.03, 0.957],
        [-0.015, 0.94],
        [-0.02, 0.9],
      ],
    ].map(([z, r]) => [z!, r! + up] as const);
    body(
      line,
      KIND.tempered,
      rng.range(0.8, 1.05),
      { from: a - half * 0.95, to: a + half * 0.95, sides: 5 },
      (k) => [line[k]![0] * l, 1 + line[k]![0] / 0.95],
    );
  }
  // The lip, round and dark, and the chamber.
  body(
    [
      [-0.03, 0.935],
      [0.0, 0.925],
      [0.012, 0.905],
      [0.006, 0.875],
      [-0.03, 0.85],
    ],
    KIND.graphite,
    1.5,
  );
  const deep = inside.at(-1)![0];
  const bright = (z: number) => dim + (1 - dim) * (z / deep) ** 2.1;
  const shine = (k: number, c: readonly number[]): Three => [c[0]! * k, c[1]! * k, c[2]! * k];
  const glows = (
    line: readonly (readonly [number, number])[],
    tone: (i: number, j: number) => Three,
    more: { inside?: boolean } = {},
  ) =>
    fire.turned(
      line.map(([z, r]) => [z * l, r] as const),
      at,
      way,
      { lot: 0, kind: KIND.fire, tone },
      {
        ...{ sides, wide: [wide, high] as const, corner, ...more },
        skin: (i: number, j: number) => [j / sides, line[i]![0]] as const,
      },
    );
  const fine = inside.flatMap(([z, r], i) => {
    const next = inside[i + 1];
    return next && next[0] - z < -0.05
      ? [0, 0.25, 0.5, 0.75, 0.97].map(
          (k) => [z + (next[0] - z) * k, r + (next[1] - r) * k] as [number, number],
        )
      : [[z, r] as [number, number]];
  });
  // Each ring is brightest where it begins and dark under the step before it.
  glows(
    fine,
    (i) => {
      const [z] = fine[i]!;
      const step = inside.filter(([q], k) => k % 2 === 0 && q >= z - 1e-6).at(-1)![0];
      return shine(bright(z) * (0.45 + 0.55 * Math.min(1, (step - z) / 0.1)), glow);
    },
    { inside: true },
  );
  const plate = [0.46, 0.4, 0.34, 0.27, 0.2, 0.12, 0.001].map((r) => [deep, r] as const);
  const heat = [0.25, 0.7, 1, 0.8, 1, 0.55, 0.4];
  glows(plate, (i) => shine(heat[i]!, hot), { inside: true });
  // In it hang two rings and a plug, held by spokes, black against the light.
  for (const [z, r, thick] of [
    [-0.5, 0.46, 0.03],
    [-0.86, 0.3, 0.028],
  ] as const) {
    body(
      [
        [z, r - thick],
        [z + 0.03, r],
        [z, r + thick],
        [z - 0.05, r + thick * 0.6],
        [z - 0.05, r - thick * 0.6],
        [z, r - thick],
      ],
      KIND.graphite,
      1.1,
    );
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      const spot = (q: number) =>
        new Vector3(
          x! + Math.cos(a) * q * wide,
          y! + Math.sin(a) * q * high,
          end! + (z - 0.02) * l,
        );
      strut(spot(r + thick * 0.5), spot(0.7), 0.012 * l, bars, 0.35);
    }
  }
  body(
    [
      [deep, 0.15],
      [-1.0, 0.11],
      [-0.84, 0.05],
      [-0.8, 0.002],
    ],
    KIND.graphite,
    1.2,
    { sides: 24 },
  );
}

/** A ring where a boat can make fast: a collar, a sunken door, and small lamps round it. */
export function dock(at: Vector3, out: Vector3, r: number, metal: Skin, lamps: Lamp[]): void {
  const turn = (line: [number, number][], kind: number, tone: number, lot = 0.3) =>
    metal.turned(
      line.map(([z, q]) => [z * r, q * r] as const),
      at,
      out,
      { lot, kind, tone },
      { sides: TUNING.dock.sides },
    );
  turn(
    [
      [-0.3, 1.32],
      [0.1, 1.28],
      [0.2, 1.2],
      [0.2, 1.02],
      [0.1, 0.98],
    ],
    KIND.ceramic,
    0.95,
  );
  turn(
    [
      [0, 1.0],
      [0.42, 0.98],
      [0.5, 0.92],
      [0.5, 0.8],
      [0.42, 0.76],
      [0.1, 0.74],
    ],
    KIND.titanium,
    1,
  );
  turn(
    [
      [0.12, 0.75],
      [0.12, 0.45],
      [0.2, 0.42],
      [0.2, 0.001],
    ],
    KIND.graphite,
    1.8,
  );
  turn(
    [
      [0.2, 0.3],
      [0.27, 0.28],
      [0.27, 0.2],
      [0.2, 0.18],
    ],
    KIND.titanium,
    0.8,
  );
  const side = new Vector3(0, 0, 1).cross(out).normalize();
  for (let i = 0; i < TUNING.dock.lamps; i++) {
    const a = ((i + 0.5) / TUNING.dock.lamps) * Math.PI * 2;
    lamps.push({
      at: at
        .clone()
        .addScaledVector(out, r * 0.24)
        .addScaledVector(side, Math.cos(a) * r * 1.11)
        .addScaledVector(new Vector3().crossVectors(out, side), Math.sin(a) * r * 1.11),
      size: 0.012,
      color: TUNING.lamp.color,
    });
  }
}

/** Round caps in a row: boats for a few people, each behind its own door. */
export function pods(
  ribs: readonly Rib[],
  strip: number,
  [from, to]: readonly [number, number],
  v: number,
  metal: Skin,
): void {
  const r = 0.075;
  for (let z = from; z <= to; z += 0.3) {
    const { at, out } = onStrip(ribs, strip, z, v);
    at.addScaledVector(out, 0.13);
    const turn = (line: [number, number][], kind: number, tone: number) =>
      metal.turned(
        line.map(([q, k]) => [q * r, k * r] as const),
        at,
        out,
        { lot: 0.2, kind, tone },
        { sides: 20 },
      );
    turn(
      [
        [-0.4, 1.25],
        [0.12, 1.22],
        [0.2, 1.12],
        [0.05, 1.02],
      ],
      KIND.graphite,
      2,
    );
    turn(
      [
        [0.05, 1.0],
        [0.22, 0.85],
        [0.36, 0.45],
        [0.4, 0.002],
      ],
      KIND.titanium,
      0.9,
    );
  }
}

/** Rails that people hold on to outside, and small lamps along a hull's upper edge. */
export function edges(
  ribs: readonly Rib[],
  rails: readonly (readonly [number, number])[],
  bars: Faces,
  lamps: Lamp[],
): void {
  const { high, thick, post } = TUNING.rail;
  for (const [from, to] of rails) {
    let last: Vector3 | null = null;
    for (let z = from; z <= to + 1e-6; z += post) {
      const { at, out } = onStrip(ribs, SHOULDER, z, 0.06);
      const [foot, top] = [0.12, 0.13 + high].map((k) => at.clone().addScaledVector(out, k)) as [
        Vector3,
        Vector3,
      ];
      strut(foot, top, thick, bars, 1.6);
      if (last) strut(last, top, thick, bars, 1.6);
      last = top;
    }
  }
  const { size, each, color } = TUNING.lamp;
  for (let z = ribs[0]!.z + 1; z < ribs.at(-1)!.z - 0.4; z += each) {
    const { at, out } = onStrip(ribs, SHOULDER, z, 0.95);
    lamps.push({ at: at.addScaledVector(out, 0.15), size, color });
  }
}
