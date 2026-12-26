import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
  hull,
  KEEL,
  type Rib,
  rib,
  SHOULDER,
} from './armour';
import { patch } from './develop';
import { clutter, type Paint, plating } from './hull';

/**
 * The ship the crew lives on, hard-edged: flat armour over dark machinery, and the turning ring. 400 m, one unit is 10 m,
 * its nose toward -z. Three forms of it, of which one is chosen.
 */
export type Form = 'spear' | 'hammer' | 'blade';

interface Body {
  ribs: Rib[];
  covers: Cover[];
}
interface Plan {
  bodies: Body[];
  ring: { z: number; r: number; wide: number; deep: number };
  /** Outline (x, z), thickness, where it is, and how far it hangs, for each blade. It is there twice, left and right. */
  blades: { line: [number, number][]; thick: number; y: number; lean: number; x: number }[];
  /** Middle (x, y), half width, half height, and where the nozzle ends. */
  engines: [number, number, number, number, number][];
  /** Lines of light: middle, half length along x, y and z. */
  lights: [number, number, number, number, number, number][];
  masts: [number, number, number, number][];
  /** The hangar: middle (z, y), length, height, and the half width of the hull there. */
  hangar: [number, number, number, number, number];
}

const all = [DECK, SHOULDER, FLANK, BILGE, KEEL] as const;
const cover = (from: number, to: number, long: number, more: Partial<Cover> = {}): Cover => ({
  ...{ from, to, long, strips: all, gap: 0.07, thick: [0.08, 0.2], bevel: 0.045 },
  ...{ open: 0.05, lean: 0.35, split: 0.35, accent: [0.05, 0.95, 0.33, 0.13], ...more },
});
/** What joins the head to the hangar: dark, with beams along it. */
const neck = (from: number, to: number, w: number): Body => ({
  ribs: [
    rib(from, [w * 0.6, w * 0.8], [w, w * 0.35, -w * 0.35], [w * 0.6, -w * 0.8]),
    rib(to, [w * 0.6, w * 0.8], [w, w * 0.35, -w * 0.35], [w * 0.6, -w * 0.8]),
  ],
  covers: [cover(0, 1, 1.7, { strips: [SHOULDER, BILGE], open: 0.25, thick: [0.12, 0.3] })],
});

const PLANS: Record<Form, Plan> = {
  // A long dagger with a second jaw below, and radiators like swept fins.
  spear: {
    bodies: [
      {
        ribs: [
          rib(-24, [0.12, 0.1], [0.4, 0.0, -0.1], [0.12, -0.22]),
          rib(-19, [0.75, 0.85], [2.0, 0.1, -0.15], [0.9, -0.6]),
          rib(-13.5, [1.25, 1.6], [3.3, 0.25, -0.25], [1.7, -0.95]),
          rib(-10.2, [1.1, 1.5], [2.5, 0.35, -0.35], [1.4, -1.0]),
          rib(-9.4, [0.8, 1.0], [1.5, 0.35, -0.35], [1.0, -0.9]),
        ],
        covers: [cover(0, 3, 2.6)],
      },
      {
        ribs: [
          rib(-20.5, [0.2, -1.25], [0.3, -1.35, -1.5], [0.1, -1.6]),
          rib(-15, [0.9, -1.15], [1.25, -1.45, -1.75], [0.35, -2.5]),
          rib(-10.6, [0.9, -1.1], [1.2, -1.4, -1.8], [0.35, -2.7]),
          rib(-9.6, [0.6, -0.9], [0.8, -1.2, -1.5], [0.3, -1.8]),
        ],
        covers: [cover(0, 2, 2.4)],
      },
      {
        ribs: [
          rib(-15.6, [0.3, 1.5], [0.42, 1.45, 1.4], [0.3, 1.0]),
          rib(-14.2, [0.5, 2.5], [0.95, 2.0, 1.6], [0.9, 1.0]),
          rib(-12.2, [0.55, 2.75], [1.05, 2.1, 1.6], [1.0, 1.0]),
          rib(-10.8, [0.4, 2.1], [0.8, 1.7, 1.4], [0.8, 1.0]),
        ],
        covers: [cover(0, 3, 1.2, { thick: [0.05, 0.1], open: 0 })],
      },
      neck(-9.8, 0, 1.25),
      {
        ribs: [
          rib(-1.2, [0.9, 1.2], [1.6, 0.6, -0.6], [0.9, -1.2]),
          rib(1.6, [1.7, 2.1], [3.5, 0.9, -0.75], [1.9, -1.7]),
          rib(6.8, [1.8, 2.2], [3.7, 0.9, -0.75], [2.0, -1.8]),
          rib(8.4, [1.4, 1.8], [2.7, 0.8, -0.8], [1.5, -1.6]),
          rib(9.2, [1.8, 2.3], [3.7, 0.8, -0.8], [2.0, -2.0]),
          rib(15.4, [2.1, 2.9], [4.6, 0.6, -0.6], [2.4, -2.5]),
          rib(17, [1.8, 2.4], [3.9, 0.6, -0.6], [2.0, -2.1]),
        ],
        covers: [
          cover(0, 1, 1.6),
          cover(1, 2, 2.6, { strips: [DECK, SHOULDER, BILGE, KEEL] }),
          cover(3, 6, 2.6),
        ],
      },
    ],
    ring: { z: -5, r: 6.2, wide: 0.85, deep: 0.5 },
    hangar: [4.2, 0.07, 4.0, 1.3, 3.5],
    blades: [
      {
        line: [
          [0, 9],
          [0, 15.6],
          [4.6, 19.4],
          [5.2, 19.4],
          [5.2, 17.6],
        ],
        ...{ thick: 0.3, y: -0.4, lean: -0.42, x: 4.0 },
      },
      {
        line: [
          [0, 10.4],
          [0, 15.4],
          [3.2, 18.6],
          [3.6, 18.6],
          [3.6, 17.2],
        ],
        ...{ thick: 0.26, y: 0.5, lean: 0.62, x: 3.9 },
      },
    ],
    engines: [
      [2.35, 1.1, 1.05, 0.8, 18.8],
      [2.35, -1.05, 1.05, 0.8, 18.8],
    ],
    lights: [
      [0, 2.28, -14.62, 0.42, 0.05, 0.04],
      [0, 2.02, -14.95, 0.36, 0.04, 0.04],
    ],
    masts: [
      [0.3, 2.7, -12, 2.4],
      [-0.4, 2.7, -11.6, 1.6],
    ],
  },
  // A heavy bow like an anvil, straight slab sides, built to be hit.
  hammer: {
    bodies: [
      {
        ribs: [
          rib(-20.6, [2.2, 0.9], [2.9, 0.35, -0.5], [2.3, -1.0]),
          rib(-18.8, [2.6, 1.9], [4.1, 0.8, -0.8], [2.9, -1.9]),
          rib(-12.4, [2.3, 2.1], [4.0, 0.9, -0.9], [2.7, -2.0]),
          rib(-10.2, [1.5, 1.6], [2.4, 0.8, -0.8], [1.6, -1.6]),
          rib(-9.4, [0.9, 1.1], [1.5, 0.5, -0.5], [0.9, -1.1]),
        ],
        covers: [cover(0, 4, 2.3, { thick: [0.12, 0.34], bevel: 0.07 })],
      },
      {
        ribs: [
          rib(-15.8, [0.8, 2.3], [1.2, 2.2, 2.0], [1.2, 1.8]),
          rib(-15, [0.9, 3.2], [1.5, 2.7, 2.1], [1.5, 1.8]),
          rib(-12.6, [0.9, 3.3], [1.5, 2.7, 2.1], [1.5, 1.8]),
          rib(-11.6, [0.6, 2.4], [1.1, 2.2, 1.9], [1.1, 1.6]),
        ],
        covers: [cover(0, 3, 1.3, { thick: [0.06, 0.14], open: 0 })],
      },
      neck(-9.8, 0, 1.5),
      {
        ribs: [
          rib(-1, [1.5, 1.6], [2.4, 0.9, -0.9], [1.5, -1.6]),
          rib(0.4, [2.5, 2.4], [3.9, 1.1, -0.9], [2.6, -2.1]),
          rib(7.2, [2.5, 2.4], [3.9, 1.1, -0.9], [2.6, -2.1]),
          rib(7.8, [2.0, 1.9], [3.0, 1.0, -0.9], [2.0, -1.7]),
          rib(8.8, [2.0, 1.9], [3.0, 1.0, -0.9], [2.0, -1.7]),
          rib(9.4, [3.0, 2.9], [5.0, 1.3, -1.2], [3.2, -2.7]),
          rib(15.6, [3.0, 3.0], [5.0, 1.3, -1.2], [3.2, -2.8]),
          rib(16.6, [2.6, 2.4], [4.2, 1.2, -1.1], [2.7, -2.3]),
        ],
        covers: [
          cover(0, 1, 1.2, { thick: [0.12, 0.3] }),
          cover(1, 2, 2.3, {
            strips: [DECK, SHOULDER, BILGE, KEEL],
            thick: [0.12, 0.34],
            bevel: 0.07,
          }),
          cover(4, 7, 2.1, { thick: [0.12, 0.34], bevel: 0.07 }),
        ],
      },
    ],
    ring: { z: -5, r: 6.4, wide: 1.1, deep: 0.65 },
    hangar: [3.8, 0.1, 4.6, 1.6, 3.9],
    blades: [
      {
        line: [
          [0, 10],
          [0, 15],
          [2.0, 16.6],
          [2.6, 16.6],
          [2.6, 11.6],
        ],
        thick: 0.7,
        y: 0.05,
        lean: 0,
        x: 4.9,
      },
    ],
    engines: [
      [0, 0.05, 2.1, 2.1, 19.6],
      [3.7, 1.0, 0.65, 0.65, 17.8],
      [3.7, -0.9, 0.65, 0.65, 17.8],
    ],
    lights: [[0, 2.86, -15.42, 0.78, 0.06, 0.05]],
    masts: [
      [0.6, 3.2, -12.8, 2],
      [-0.6, 3.2, -13.2, 1.4],
    ],
  },
  // Low and very wide, all slopes, with two forward points: a night bomber the size of a town.
  blade: {
    bodies: [
      {
        ribs: [
          rib(-16.8, [0.5, 0.35], [1.0, 0.05, -0.05], [0.5, -0.35]),
          rib(-13.4, [0.9, 1.1], [3.4, 0.08, -0.08], [1.2, -0.8]),
          rib(-10.6, [1.0, 1.4], [3.6, 0.1, -0.1], [1.3, -1.0]),
          rib(-9.4, [0.8, 1.0], [1.7, 0.2, -0.2], [0.9, -0.9]),
        ],
        covers: [cover(0, 2, 2.4)],
      },
      {
        ribs: [
          rib(-13.6, [0.25, 1.1], [0.5, 1.0, 0.95], [0.5, 0.7]),
          rib(-12.4, [0.4, 1.9], [0.95, 1.4, 1.2], [1.0, 0.7]),
          rib(-10.6, [0.4, 1.9], [0.9, 1.4, 1.2], [1.0, 0.7]),
          rib(-9.8, [0.3, 1.3], [0.6, 1.1, 1.0], [0.7, 0.7]),
        ],
        covers: [cover(0, 3, 1.2, { thick: [0.05, 0.1], open: 0 })],
      },
      neck(-9.8, 0, 1.2),
      {
        ribs: [
          rib(-1, [0.8, 1.1], [1.7, 0.3, -0.3], [0.9, -1.1]),
          rib(2, [1.5, 1.9], [4.3, 0.75, -0.75], [1.9, -1.5]),
          rib(6.6, [1.7, 2.1], [5.4, 0.75, -0.75], [2.2, -1.7]),
          rib(13, [1.9, 2.2], [7.6, 0.25, -0.25], [2.6, -1.8]),
          rib(16, [1.7, 1.8], [6.8, 0.25, -0.25], [2.4, -1.5]),
        ],
        covers: [
          cover(0, 1, 1.6),
          cover(1, 2, 2.4, { strips: [DECK, SHOULDER, BILGE, KEEL] }),
          cover(2, 4, 2.6),
        ],
      },
    ],
    ring: { z: -5, r: 6.0, wide: 0.75, deep: 0.45 },
    hangar: [4.3, 0.0, 3.6, 1.2, 4.3],
    blades: [
      {
        line: [
          [0, -13.6],
          [0.9, -10.6],
          [1.7, -11.4],
          [1.0, -22.6],
          [0.7, -22.6],
        ],
        thick: 0.55,
        y: 0,
        lean: 0,
        x: 2.4,
      },
      {
        line: [
          [0, 11],
          [0, 15.6],
          [2.8, 19.6],
          [3.3, 19.6],
          [3.3, 18.2],
        ],
        thick: 0.26,
        y: 0.9,
        lean: 0.95,
        x: 4.2,
      },
    ],
    engines: [
      [1.35, 0.1, 1.15, 0.8, 17.6],
      [3.9, 0.02, 1.15, 0.55, 17.4],
    ],
    lights: [[0, 1.62, -12.95, 0.4, 0.05, 0.04]],
    masts: [[0.2, 1.8, -11.2, 1.8]],
  },
};

/** A ring round the z axis: flat faces across, smooth round the turn. `shape` is its section, out and along. */
function rim(r: number, shape: readonly [number, number][], n: number): BufferGeometry {
  const [p, way]: [number[], number[]] = [[], []];
  shape.forEach(([o0, z0], k) => {
    const [o1, z1] = shape[(k + 1) % shape.length]!;
    const l = Math.hypot(z1 - z0, o1 - o0);
    const [no, nz] = [(z1 - z0) / l, -(o1 - o0) / l];
    for (let i = 0; i < n; i++) {
      const at = (j: number, o: number, z: number) => {
        const a = (j / n) * Math.PI * 2;
        p.push((r + o) * Math.cos(a), (r + o) * Math.sin(a), z);
        way.push(no * Math.cos(a), no * Math.sin(a), nz);
      };
      at(i, o0, z0);
      at(i + 1, o0, z0);
      at(i, o1, z1);
      at(i + 1, o0, z0);
      at(i + 1, o1, z1);
      at(i, o1, z1);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(way, 3));
  return g;
}
const cutBox = (deep: number, wide: number, c: number): [number, number][] => [
  [deep, -wide + c],
  [deep, wide - c],
  [deep - c, wide],
  [-deep + c, wide],
  [-deep, wide - c],
  [-deep, -wide + c],
  [-deep + c, -wide],
  [deep - c, -wide],
];

export function warship(
  form: Form,
  torn: [number, number, number, number][] = [],
  engines = 1,
): Group {
  const plan = PLANS[form];
  const ship = new Group();
  const rng = makeRng(derive(0, `warship-${form}`));
  const base: Paint = {
    ...{ color: '#8d949e', cell: 2.2, fine: 0.7, seam: 0.35, pane: 0.9, windows: 0.22, torn },
    ...{ wear: 0.3, neat: 1, rough: 0.34, metal: 0.75 },
  };
  const shell = plating(base);
  shell.vertexColors = true;
  const plain = plating({ ...base, windows: 0 });
  plain.vertexColors = true;
  const [hz, hy, long, high, half] = plan.hangar;
  const under = plating({
    ...{ ...base, color: '#262a31', windows: 0, rough: 0.4, seam: 1, cell: 0.6 },
    ...{ door: [hz, hy, long / 2, high / 2], trim: '#a8441a' },
  });
  const living = plating({ ...base, windows: 0.75, seam: 0.8, cell: 1.6 });
  const small = plating({ color: '#565c66', cell: 0.3, wear: 0.3, neat: 0.5, metal: 0.7, torn });
  const add = (g: BufferGeometry, m: Material | Material[]) => {
    const mesh = new Mesh(g, m);
    ship.add(mesh);
    return mesh;
  };
  const lit = (r: number, g: number, b: number, k = 1) =>
    new MeshBasicMaterial({ color: new Color(r * k, g * k, b * k) });

  const slabs = new Faces();
  for (const { ribs, covers } of plan.bodies) {
    const bare = hull(ribs).done();
    bare.deleteAttribute('color');
    add(bare, under);
    const doorway = (p: Vector3) =>
      Math.abs(p.z - hz) < long / 2 + 0.3 &&
      Math.abs(p.y - hy) < high / 2 + 0.3 &&
      Math.abs(p.x) > 2;
    ship.add(clutter(bare, small, rng, 900, 0.13, (p) => (doorway(p) ? 0 : 1)));
    for (const c of covers) armour(ribs, c, rng, slabs);
  }
  add(slabs.done(), shell);

  // The hangar, lit from inside.
  const inside = patch(
    new MeshStandardMaterial({
      ...{ color: '#4a4038', roughness: 0.6, side: DoubleSide },
      ...{ emissive: '#c07838', emissiveIntensity: 0.5 },
    }),
  );
  const nothing = new MeshBasicMaterial({ visible: false });
  const hall = new BoxGeometry((half - 0.2) * 2, high, long).translate(0, hy, hz);
  add(hall, [nothing, nothing, inside, inside, inside, inside]).userData.isLight = true;
  for (let i = 0; i < 4; i++)
    for (const side of [-1, 1])
      add(
        new BoxGeometry(1.4, 0.05, 0.1).translate(
          side * (half - 1.2),
          hy + high / 2 - 0.06,
          hz + ((i + 0.5) / 4 - 0.5) * long,
        ),
        lit(6, 4.4, 2.6),
      ).userData.isLight = true;

  for (const b of plan.blades) {
    const one = new Faces(false);
    blade(b.line, b.thick, b.thick * 0.36, one);
    for (const side of [-1, 1]) {
      const g = one.done().rotateZ(b.lean).translate(b.x, b.y, 0);
      if (side < 0) flip(g.scale(-1, 1, 1));
      add(g, plain);
    }
  }

  // The ring, clasped by blocks, on flat spokes.
  const { z, r, wide, deep } = plan.ring;
  add(rim(r, cutBox(deep, wide, deep * 0.45), 200).translate(0, 0, z), living);
  add(rim(1.75, cutBox(0.35, 1.5, 0.2), 8).translate(0, 0, z), under);
  const n = 12;
  const box = (w: number, h: number, l: number, turn: (f: BufferGeometry) => void) => {
    const own = new Faces(false);
    blade(
      [
        [-w, -l],
        [w, -l],
        [w, l],
        [-w, l],
      ],
      h * 2,
      Math.min(w, h, l) * 0.3,
      own,
    );
    const geo = own.done();
    turn(geo);
    add(geo, plain);
  };
  for (let i = 0; i < n; i++)
    box(0.5, deep + 0.07, wide + 0.07, (g) =>
      g
        .translate(0, r, 0)
        .rotateZ((i / n) * Math.PI * 2)
        .translate(0, 0, z),
    );
  for (let i = 0; i < 4; i++)
    for (const at of [-0.55, 0.55])
      box(0.16, (r - 1.6) / 2, 0.3, (g) =>
        g
          .translate(0, (r + 1.6) / 2, at)
          .rotateZ(((i + 0.5) / 4) * Math.PI * 2)
          .translate(0, 0, z),
      );

  // Square nozzles with cut corners, glowing deep inside.
  for (const [x, y, w, h, end] of plan.engines)
    for (const side of x === 0 ? [1] : [-1, 1]) {
      const c = Math.min(w, h) * 0.35;
      const tube = (a: number, z0: number, b: number, z1: number, inside: boolean) => {
        const f = new Faces(false);
        const ring = (k: number, zz: number) =>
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
          ).map(([px, py]) => new Vector3(side * x + px * k, y + py * k, zz));
        const [p, q] = [ring(a, z0), ring(b, z1)];
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          const out = p[i]!.clone()
            .add(p[j]!)
            .multiplyScalar(0.5)
            .sub(new Vector3(side * x, y, z0));
          f.fan([p[i]!, p[j]!, q[j]!, q[i]!], inside ? out.negate() : out);
        }
        add(f.done(), inside ? under : plain);
      };
      tube(0.8, end - 3, 1, end - 1.2, false);
      tube(1, end - 1.2, 0.94, end, false);
      tube(0.94, end, 0.82, end - 0.05, false);
      tube(0.82, end - 0.05, 0.7, end - 1.3, true);
      const glow = new BoxGeometry(w * 1.5, h * 1.5, 0.06).translate(side * x, y, end - 0.75);
      add(glow, lit(2.6, 6, 11, engines)).userData.isLight = true;
    }
  for (const [x, y, at, a, b, c] of plan.lights)
    add(new BoxGeometry(a * 2, b * 2, c * 2).translate(x, y, at), lit(4, 3, 1.7)).userData.isLight =
      true;
  for (const [x, y, at, l] of plan.masts)
    add(
      new CylinderGeometry(0.012, 0.045, l, 6).toNonIndexed().translate(x, y + l / 2 - 0.1, at),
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
