import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
} from 'three';
import { THROUGH } from './film';
import {
  engraving,
  type GateUniforms,
  join,
  LAMP,
  lamp,
  lampMaterial,
  metal,
  over,
  type Pair,
  parts,
  plate,
  stud,
} from './parts';
import type { Design } from './types';

/**
 * Blades like those of a camera close it. To open, each swings out to the rim and turns on its edge, so that together
 * they line a short tunnel.
 */
const TUNING = {
  blades: 14,
  /** The circle of the blades' feet. */
  foot: 1.035,
  /** Steps along a blade. */
  steps: 28,
  /** It goes on under the ring beyond its foot by so much, rad. */
  tuck: 0.2,
  /** How much wider a blade is than its share, and its least half width. */
  overlap: 1.42,
  tip: 0.004,
  /** Thickness as a share of its width. */
  thick: [0.05, 0.0015],
  /** How far it leans over the next one when shut, rad. */
  lean: 0.13,
  /** The turning on its edge begins after this share of the swing. */
  roll: 0.25,
  /** Its foot reaches no farther than this, radii. On its edge it draws in by this share. */
  most: 1.15,
  narrow: 0.45,
  /** The shadow of the next blade: how dark, and where it begins and is full, in half widths. */
  shadow: { dark: 0.1, from: -0.25, to: 0.5 },
  /** Cells of the gauge between two feet. */
  cells: 5,
};
const SWING = Math.PI / 3;
const TURN = Math.PI * 2;
const soft = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Across a blade: share of the half width, and height in half thicknesses. A raised spine runs along its middle. */
const OUTLINE: readonly Pair[] = [
  [-1, 0],
  [-0.93, -1],
  [-0.3, -1],
  [-0.22, -1.9],
  [0.22, -1.9],
  [0.3, -1],
  [0.42, -1],
  [0.62, -1],
  [0.93, -1],
  [1, 0],
  [0.93, 1],
  [0.3, 1],
  [0.22, 1.9],
  [-0.22, 1.9],
  [-0.3, 1],
  [-0.42, 1],
  [-0.62, 1],
  [-0.93, 1],
];
/** The strips of light near its two edges, one on each face. */
const STRIPS: readonly [Pair, Pair][] = [
  [
    [0.9, 1.1],
    [0.84, 1.1],
  ],
  [
    [-0.9, -1.1],
    [-0.84, -1.1],
  ],
];

/** Writes the points of the first blade at a moment of the opening. Returns how far from the middle all is free. */
export function bend(open: number, across: readonly Pair[], out: Float32Array): number {
  const { blades, foot, steps, tuck, overlap, tip, thick, lean, roll, most, narrow } = TUNING;
  const beta = Math.PI - SWING * (1 - soft(open / 0.85));
  const rolled = soft((open - roll) / (1 - roll));
  const turn = lean + (Math.PI / 2 - lean) * rolled;
  const middle = [foot + foot * Math.cos(beta), foot * Math.sin(beta)] as const;
  let free = Infinity;
  let k = 0;
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * (SWING + tuck) - tuck;
    const from = beta + Math.PI - s;
    const way = [Math.cos(from), Math.sin(from)] as const;
    // How far from the middle this part is when shut decides how wide it is.
    const r = 2 * foot * Math.sin((SWING - s) / 2);
    const wide = (((0.5 * TURN) / blades) * r * overlap * 0.93 + tip) * (1 - narrow * rolled);
    const deep = wide * thick[0]! + thick[1]!;
    for (const [w, h] of across) {
      const [x, y] = [
        w * wide * Math.cos(turn) - h * deep * Math.sin(turn),
        w * wide * Math.sin(turn) + h * deep * Math.cos(turn),
      ];
      let [px, py] = [middle[0] + way[0] * (foot + x), middle[1] + way[1] * (foot + x)];
      // The end of its foot stays inside the ring.
      const inside = Math.min(1, most / Math.hypot(px, py));
      [px, py] = [px * inside, py * inside];
      out[k++] = px;
      out[k++] = py;
      out[k++] = y;
      free = Math.min(free, Math.hypot(px, py));
    }
  }
  return free;
}

/** Bands between neighbours of an outline, each with corners of its own, so that edges are hard. */
function bladeShape(pairs: readonly [Pair, Pair][]) {
  const { steps } = TUNING;
  const across = pairs.flat();
  const g = new BufferGeometry();
  const data = new Float32Array((steps + 1) * across.length * 3);
  const place = new BufferAttribute(data, 3).setUsage(DynamicDrawUsage);
  const [uv, index]: [number[], number[]] = [[], []];
  for (let i = 0; i <= steps; i++) for (const [w] of across) uv.push((i / steps) * 1.05, w * 0.22);
  const n = across.length;
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < n; j += 2) {
      const [a, b, c, d] = [i * n + j, i * n + j + 1, (i + 1) * n + j, (i + 1) * n + j + 1];
      index.push(a, b, c, b, d, c);
    }
  g.setAttribute('position', place);
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return { g, across, data, place };
}

export function createIris(uniforms: GateUniforms): Design {
  const { blades, cells } = TUNING;
  const object = new Group();
  const steel = metal('#a9b2c6', 0.25, uniforms);
  const navy = metal('#2c418c', 0.22, uniforms);
  const gold = metal('#e0a868', 0.2, uniforms);
  const dark = metal('#2a3044', 0.45, uniforms);
  const lights = lampMaterial(uniforms);
  const all = [-0.0001, TURN] as const;

  const share = TURN / blades;
  const armour = parts(blades, 0.014, 0.5);
  const add = (geometry: BufferGeometry, material: typeof steel | typeof lights) => {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    object.add(mesh);
  };
  add(
    join([
      plate([1.06, 1.175], [-0.062, 0.062], [0, TURN], 0.01),
      // Clamps round the outside, one for each blade.
      ...parts(blades, 0.3).map((a) => plate([1.17, 1.204], [-0.046, 0.046], a, 0.008)),
      // The bed of the gauge.
      ...([1, -1] as const).map((side) =>
        plate([1.108, 1.137], over(side, 0.055, 0.074), [0, TURN], 0.004),
      ),
    ]),
    dark,
  );
  add(
    join(
      ([1, -1] as const).flatMap((side) => {
        return armour.flatMap(([a, b], i) => {
          const third = (b - a) / 3;
          return i % 2
            ? [plate([1.141, 1.196], over(side, 0.05, 0.088), [a, b], 0.009)]
            : [
                plate([1.141, 1.206], over(side, 0.05, 0.094), [a, a + third - 0.005], 0.009),
                plate(
                  [1.141, 1.196],
                  over(side, 0.05, 0.082),
                  [a + third + 0.005, b - third - 0.005],
                  0.009,
                ),
                plate([1.141, 1.206], over(side, 0.05, 0.094), [b - third + 0.005, b], 0.009),
              ];
        });
      }),
    ),
    navy,
  );
  add(
    join(
      ([1, -1] as const).flatMap((side) => [
        ...armour.map((a) => plate([1.052, 1.104], over(side, 0.05, 0.096), a, 0.009)),
        // Heads of the bolts, two on each plate.
        ...armour.flatMap(([a, b]) =>
          [0.16, 0.84].map((k) => stud(1.168, a + (b - a) * k, over(side, 0.08, 0.101), 0.0075, 6)),
        ),
      ]),
    ),
    steel,
  );
  add(
    join([
      ...([1, -1] as const).flatMap((side) => [
        plate([1.044, 1.056], over(side, 0.04, 0.104), [0, TURN], 0.004),
        // The pins that the blades turn on.
        ...armour.flatMap(([a]) => [
          stud(1.078, a - 0.007, over(side, 0.09, 0.112), 0.021, 24),
          stud(1.078, a - 0.007, over(side, 0.11, 0.12), 0.011, 6),
        ]),
        ...armour.map(([a, b]) =>
          plate(
            [1.2, 1.212],
            over(side, 0.02, 0.05),
            [a + (b - a) * 0.36, b - (b - a) * 0.36],
            0.004,
          ),
        ),
      ]),
    ]),
    gold,
  );
  add(
    join(
      ([1, -1] as const).flatMap((side) => [
        ...parts(blades * cells, 0.018).map((a) =>
          lamp([1.113, 1.132], side, 0.0755, a, LAMP.gauge),
        ),
        lamp([1.033, 1.0435], side, 0.101, all, LAMP.state, 1.3),
        ...armour.map(([a, b]) =>
          lamp([1.076, 1.08], side, 0.0975, [a + share * 0.3, b - share * 0.3], LAMP.runner),
        ),
      ]),
    ),
    lights,
  );

  const body = bladeShape(
    OUTLINE.map((p, i) => [p, OUTLINE[(i + 1) % OUTLINE.length]!] as [Pair, Pair]),
  );
  const strip = bladeShape(STRIPS);
  const count = strip.data.length / 3;
  strip.g.setAttribute(
    'aLamp',
    new Float32BufferAttribute(Array.from({ length: count }, () => [LAMP.state, 0, 0.8]).flat(), 3),
  );
  const uv = strip.g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < count; i++) uv.setY(i, i % 2);
  const blade = metal('#808cab', 0.24, uniforms, { vertexColors: true, map: engraving() });
  const turns = Array.from({ length: blades }, (_, i) => new Matrix4().makeRotationZ(i * share));
  for (const [g, m] of [
    [body.g, blade],
    [strip.g, lights],
  ] as const) {
    const mesh = new InstancedMesh(g, m, blades);
    for (const [i, turn] of turns.entries()) mesh.setMatrixAt(i, turn);
    mesh.frustumCulled = false;
    object.add(mesh);
  }
  const shade = new BufferAttribute(new Float32Array(body.data.length), 3).setUsage(
    DynamicDrawUsage,
  );
  body.g.setAttribute('color', shade);
  /** The next blade lies over this one and keeps the sun off it. It is less as they swing apart. */
  const shadow = (open: number) => {
    const { dark: least, from, to } = TUNING.shadow;
    const n = body.across.length;
    for (let i = 0; i < shade.count; i++) {
      const [w, h] = body.across[i % n]!;
      const under = soft(((h < 0 ? w : -w) - from) / (to - from));
      shade.setX(i, 1 - (1 - least) * under * (1 - soft(open * 1.4)));
      shade.setY(i, shade.getX(i));
      shade.setZ(i, shade.getX(i));
    }
    shade.needsUpdate = true;
  };
  let was = -1;
  let hole = 0;
  return {
    ...{ object, metals: [steel, navy, gold, dark, blade], through: THROUGH.funnel },
    update({ open }) {
      if (open !== was) {
        was = open;
        hole = bend(open, body.across, body.data);
        bend(open, strip.across, strip.data);
        shadow(open);
        for (const { g, place } of [body, strip]) {
          place.needsUpdate = true;
          g.computeVertexNormals();
        }
      }
      return open > 0 ? Math.min(1.03, hole) : 0;
    },
  };
}
