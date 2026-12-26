import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  TorusGeometry,
  Vector2,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { patch } from './develop';
import { clutter, type Paint, plating, type Section, sleek } from './hull';

/**
 * The ship the crew lives on: 400 m, one unit is 10 m, its nose toward -z. One long polished hull from the bridge through
 * the turning ring where they live, past the hangar, to the engines.
 */
export const RING = { z: -5.5, r: 6.2 } as const;
export const HANGAR = { z: 4.2, y: 0.1, long: 4.6, high: 1.5 } as const;
export const ENGINES: readonly [number, number][] = [
  [-2.3, 1.05],
  [2.3, 1.05],
  [-2.3, -1.2],
  [2.3, -1.2],
];
const TAIL = 19;
const COPPER = '#b8501f';

const s = (z: number, w: number, t: number, b: number, slope = 0.72): Section => ({
  ...{ z, w, t, b, slope },
});
/** The hull from above and from the side, nose to tail. */
const HULL: readonly Section[] = [
  s(-21.6, 0.5, 0.0, 0.42),
  s(-21.0, 1.35, 0.3, 0.68),
  s(-19.0, 2.45, 0.8, 0.98),
  s(-16, 3.2, 1.2, 1.22),
  s(-13, 3.15, 1.4, 1.3),
  s(-10.6, 2.1, 1.24, 1.12),
  s(-8.4, 1.4, 1.02, 0.96),
  s(-5.5, 1.22, 0.95, 0.92),
  s(-2.6, 1.4, 1.02, 0.96),
  s(-0.4, 2.3, 1.4, 1.35),
  s(1.8, 3.2, 1.85, 1.75),
  s(4.2, 3.5, 2.05, 1.9),
  s(7, 3.45, 2.1, 1.95),
  s(9.5, 3.5, 2.2, 2.1),
  s(12.5, 3.85, 2.4, 2.35),
  s(15, 3.8, 2.35, 2.35),
  s(17.2, 3.3, 2.05, 2.1),
];

/** A tube round the z axis: `shape` is its section, out and along, and turns once round it. */
function hoop(r: number, shape: [number, number][], n: number): BufferGeometry {
  const [p, wrap, index]: [number[], number[], number[]] = [[], [], []];
  const m = shape.length;
  let far = 0;
  for (let k = 0; k <= m; k++) {
    const [out, z] = shape[k % m]!;
    const [o, y] = shape[(k + m - 1) % m]!;
    if (k > 0) far += Math.hypot(out - o, z - y);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      p.push((r + out) * Math.cos(a), (r + out) * Math.sin(a), z);
      wrap.push(a * r, far);
      if (k < m && i < n) {
        const q = k * (n + 1) + i;
        index.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new Float32BufferAttribute(wrap, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g.toNonIndexed();
}
/** A rounded box as a section: half as deep and half as wide as given, `soft` 2 is an ellipse, more is squarer. */
const oval = (deep: number, wide: number, soft: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const [c, q] = [Math.cos(a), Math.sin(a)];
    return [
      deep * Math.sign(c) * Math.abs(c) ** (2 / soft),
      wide * Math.sign(q) * Math.abs(q) ** (2 / soft),
    ];
  });
const turned = (line: [number, number][], n: number) =>
  new LatheGeometry(
    line.map(([a, b]) => new Vector2(a, b)),
    n,
  ).rotateX(Math.PI / 2);

export interface Damage {
  torn: [number, number, number, number][];
}

/** `detail` 1 is for a ship that fills the picture. A distant one keeps its form with 0.3. */
export function homeShip(damage: Damage = { torn: [] }, engines = 1, detail = 1): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'home-ship'));
  const n = (full: number, least = 12) => Math.max(least, Math.round((full * detail) / 4) * 4);
  const base: Paint = {
    ...{ color: '#c9ced6', cell: 1.15, fine: 0.2, windows: 0.2, wear: 0.1, torn: damage.torn },
    ...{ neat: 1, wrapped: true, rough: 0.22, metal: 0.8, trim: COPPER },
  };
  const { z, y, long, high } = HANGAR;
  const skin = plating({
    ...{ ...base, stripe: [0.62, 0.075, 1] },
    door: [z, y, long / 2, high / 2],
  });
  const clean = plating({ ...base, windows: 0, fine: 0 });
  const living = plating({ ...base, windows: 0.8, cell: 1.0, fine: 0 });
  const dark = plating({ ...base, color: '#3a4049', cell: 0.6, windows: 0, rough: 0.26 });
  const copper = plating({ ...base, color: COPPER, windows: 0, fine: 0, rough: 0.24, metal: 0.95 });
  const small = plating({ color: '#6d737c', cell: 0.3, wear: 0.3, neat: 0.5, metal: 0.7 });
  const lit = (r: number, g: number, b: number) =>
    new MeshBasicMaterial({ color: new Color(r, g, b) });
  const add = (g: BufferGeometry, m: Material) => {
    const mesh = new Mesh(g, m);
    ship.add(mesh);
    return mesh;
  };

  add(sleek(HULL, 2.7, n(200, 40), n(112, 20)), skin);
  // The bridge grows out of the back of the head, a band of glass round its front.
  add(
    sleek(
      [
        s(-16.6, 0.3, 1.1, 0, 0.8),
        s(-15.6, 0.85, 1.72, 0, 0.7),
        s(-14.2, 1.12, 2.12, 0, 0.66),
        s(-12.4, 1.05, 2.1, 0, 0.66),
        s(-10, 0.7, 1.6, 0, 0.7),
        s(-8, 0.25, 0.9, 0, 0.8),
      ],
      ...([2.3, n(72, 16), n(72, 16)] as const),
    ),
    plating({ ...base, windows: 0, fine: 0, visor: [1.6, 0.24, -11.6] }),
  );

  // The ring, its spokes, and the drum it turns on.
  const rim = hoop(RING.r, oval(0.5, 1.0, 3.4, n(40, 12)), n(220, 48));
  add(rim.translate(0, 0, RING.z), living);
  for (const side of [-1, 1])
    add(
      new TorusGeometry(RING.r, 0.075, n(12, 6), n(220, 48)).translate(0, 0, RING.z + side * 1.0),
      copper,
    );
  const drum: [number, number][] = [
    [1.2, -2.1],
    [1.5, -1.8],
    [1.72, -1.1],
    [1.78, 0],
    [1.72, 1.1],
    [1.5, 1.8],
    [1.2, 2.1],
  ];
  add(turned(drum, n(96, 20)).toNonIndexed().translate(0, 0, RING.z), dark);
  for (const at of [-1.35, 1.35])
    add(new TorusGeometry(1.68, 0.06, n(12, 6), n(96, 20)).translate(0, 0, RING.z + at), copper);
  const spoke = sleek(
    [
      { z: 1.4, w: 0.95, t: 0.3, b: 0.3, slope: 1 },
      { z: 2.6, w: 0.5, t: 0.17, b: 0.17, slope: 1 },
      { z: 4.8, w: 0.42, t: 0.15, b: 0.15, slope: 1 },
      { z: RING.r - 0.35, w: 0.8, t: 0.3, b: 0.3, slope: 1 },
    ],
    ...([2, n(32, 6), n(32, 10)] as const),
  ).rotateY(Math.PI / 2);
  for (let i = 0; i < 5; i++)
    add(
      spoke
        .clone()
        .rotateZ((i / 5) * Math.PI * 2 + 0.3)
        .translate(0, 0, RING.z),
      clean,
    );

  // The hangar behind its two rounded doors, lit from inside.
  const inside = patch(
    new MeshStandardMaterial({
      ...{ color: '#4a4038', roughness: 0.6, side: DoubleSide },
      ...{ emissive: '#c07838', emissiveIntensity: 0.4 },
    }),
  );
  const open = new MeshBasicMaterial({ visible: false });
  const walls = [open, open, inside, inside, inside, inside];
  const hall = new Mesh(new BoxGeometry(6.6, high * 1.05, long * 1.02), walls);
  hall.position.set(0, y, z);
  hall.userData.isLight = true;
  ship.add(hall);
  const lamp = lit(6, 4.4, 2.6);
  for (let i = 0; i < 5; i++)
    for (const side of [-1, 1]) {
      const strip = new BoxGeometry(1.8, 0.05, 0.1);
      const at = z + ((i + 0.5) / 5 - 0.5) * long;
      add(strip.translate(side * 2.2, y + high / 2 - 0.06, at), lamp).userData.isLight = true;
    }
  const boat = sleek(
    [
      s(-0.75, 0.04, 0.02, 0.05),
      s(-0.3, 0.16, 0.1, 0.1),
      s(0.2, 0.22, 0.17, 0.12),
      s(0.6, 0.15, 0.12, 0.1),
    ],
    ...([2.2, n(24, 6), n(24, 10)] as const),
  );
  for (const side of [-1, 1])
    for (const at of [-1.4, 0, 1.4])
      add(
        boat
          .clone()
          .rotateY((side * -Math.PI) / 2)
          .translate(side * 2.5, y - high / 2 + 0.2, z + at),
        small,
      ).userData.isLight = true;

  // Two long engine bodies on swept wings, and a low fin.
  for (const side of [-1, 1]) {
    const pod: [number, number][] = [
      [0.0, 6.2],
      [0.3, 6.4],
      [0.62, 7.2],
      [0.9, 8.8],
      [1.04, 11],
      [1.04, 14],
      [0.92, 16.6],
      [0.74, 18.2],
      [0.6, 18.2],
      [0.5, 17.4],
    ];
    const x = side * 5.9;
    add(turned(pod, n(72, 16)).toNonIndexed().translate(x, 0.1, 0), clean);
    for (const [r, at] of [
      [0.9, 8.7],
      [0.78, 18.0],
    ] as const)
      add(new TorusGeometry(r, 0.07, n(12, 6), n(72, 16)).translate(x, 0.1, at), copper);
    add(
      new CylinderGeometry(0.6, 0.6, 0.05, n(48, 12)).rotateX(Math.PI / 2).translate(x, 0.1, 17.9),
      lit(3 * engines, 7 * engines, 13 * engines),
    );
    // A line of blue light down its side.
    const line = new CapsuleGeometry(0.035, 5, 4, 8).rotateX(Math.PI / 2);
    add(line.translate(x + side * 1.03, 0.1, 12.4), lit(0.8 * engines, 2 * engines, 3.6 * engines));
    const wing = sleek(
      [
        { z: 2.6, w: 2.7, t: 0.34, b: 0.34, x: -11.4 * side, slope: 1 },
        { z: 4.2, w: 2.1, t: 0.2, b: 0.2, x: -12.4 * side, slope: 1 },
        { z: 5.7, w: 1.9, t: 0.22, b: 0.22, x: -13.2 * side, slope: 1 },
      ],
      ...([2, n(24, 6), n(48, 12)] as const),
    ).rotateY((side * Math.PI) / 2);
    add(wing.translate(0, 0.1, 0), clean);
  }
  add(
    sleek(
      [
        s(8.4, 0.05, 2.0, -1.2, 0.6),
        s(11, 0.2, 2.9, -1.2, 0.4),
        s(14, 0.22, 4.1, -1.2, 0.3),
        s(15.6, 0.16, 4.5, -1.2, 0.3),
        s(16.6, 0.05, 4.4, -1.2, 0.4),
      ],
      ...([2.2, n(40, 10), n(40, 12)] as const),
    ),
    clean,
  );
  for (const [ex, ey] of ENGINES) {
    const bell: [number, number][] = [
      [0.55, 0],
      [0.8, 0.5],
      [1.0, 1.3],
      [1.06, 2.2],
      [0.98, 2.2],
      [0.9, 1.4],
      [0.6, 0.5],
    ];
    add(
      turned(bell, n(56, 14))
        .toNonIndexed()
        .translate(ex, ey, TAIL - 2.6),
      dark,
    );
    add(new TorusGeometry(1.03, 0.05, n(12, 6), n(56, 14)).translate(ex, ey, TAIL - 0.4), copper);
    add(
      new CylinderGeometry(0.93, 0.7, 0.1, n(40, 12)).rotateX(Math.PI / 2),
      lit(3 * engines, 7 * engines, 13 * engines),
    ).position.set(ex, ey, TAIL - 0.95);
  }

  // A few fine things, so that its size can be read: masts, and machinery sunk into the spine.
  for (const [mx, my, mz, l] of [
    [0.3, 2.0, -12.2, 2.2],
    [-0.35, 2.0, -11.8, 1.5],
  ] as const)
    add(new CylinderGeometry(0.012, 0.045, l, 6).translate(mx, my + l / 2 - 0.1, mz), small);
  const spine = sleek(
    [s(0.6, 0.3, 1.5, -0.9), s(2, 0.55, 2.0, -1.1), s(8, 0.55, 2.22, -1.2), s(9.4, 0.3, 2.2, -1.2)],
    ...([3, n(40, 8), n(32, 10)] as const),
  );
  add(spine, dark);
  ship.add(
    clutter(spine, small, rng, Math.round(260 * detail), 0.12, (_, way) => (way.y > 0.5 ? 1 : 0)),
  );
  return ship;
}
