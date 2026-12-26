import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { patch } from './develop';
import { clutter, loft, type Paint, plating, type Section } from './hull';

/**
 * The ship the crew lives on: 400 m, one unit is 10 m, its nose toward -z. A head with the bridge, a long neck through the
 * turning ring where they live, the hangar, and the engines.
 */
export const RING = { z: -5.5, r: 6.2 } as const;
export const HANGAR = { z: 4.2, long: 4.4, high: 1.35, x: 3.45 } as const;
export const ENGINES: readonly [number, number][] = [
  [-2.5, 1.1],
  [2.5, 1.1],
  [-2.5, -1.3],
  [2.5, -1.3],
];
const TAIL = 19;

const s = (z: number, w: number, t: number, b: number, cut = 0.35, slope = 0.7): Section => ({
  ...{ z, w, t, b, cut, slope },
});

/** The ring's rim: a tube with a square section, in flat faces. */
function ring(r: number, wide: number, deep: number, n: number): BufferGeometry {
  const p: number[] = [];
  const c = 0.28;
  const shape: [number, number][] = [
    [deep, -wide * (1 - c)],
    [deep, wide * (1 - c)],
    [deep * (1 - c), wide],
    [-deep * (1 - c), wide],
    [-deep, wide * (1 - c)],
    [-deep, -wide * (1 - c)],
    [-deep * (1 - c), -wide],
    [deep * (1 - c), -wide],
  ];
  const at = (i: number, k: number) => {
    const a = (i / n) * Math.PI * 2;
    const [out, z] = shape[k % 8]!;
    // Every sixth piece stands a little higher.
    return [(r + out) * Math.cos(a), (r + out) * Math.sin(a), z] as const;
  };
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 8; k++) {
      const [a, b, d, e] = [at(i, k), at(i, k + 1), at(i + 1, k), at(i + 1, k + 1)];
      p.push(...a, ...d, ...b, ...b, ...d, ...e);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export interface Damage {
  torn: [number, number, number, number][];
}

export function homeShip(damage: Damage = { torn: [] }, engines = 1): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'home-ship'));
  const base: Paint = {
    ...{ color: '#a9adb3', cell: 0.9, windows: 0.34, wear: 0.55, torn: damage.torn },
    ...{ stripe: [0.42, 0.13, 1], trim: '#b8481c', rough: 0.5, metal: 0.4 },
  };
  const pale = plating(base);
  const dark = plating({ ...base, color: '#4d5259', cell: 0.45, windows: 0, stripe: [0, 0, 0] });
  const small = plating({ ...base, color: '#7b8087', cell: 0.3, windows: 0, stripe: [0, 0, 0] });
  const inside = patch(
    new MeshStandardMaterial({ color: '#4a4038', roughness: 0.9, side: DoubleSide, emissive: '#c07838', emissiveIntensity: 0.22 }),
  );
  const add = (g: BufferGeometry, m = pale) => {
    const mesh = new Mesh(g, m);
    ship.add(mesh);
    return g;
  };
  const busy = (g: BufferGeometry, n: number, size: number, keep?: Parameters<typeof clutter>[5]) =>
    ship.add(clutter(g, small, rng, n, size, keep));

  // The head: a flat wedge with a step in it.
  const head = add(
    loft([
      s(-21, 1.3, 0.25, 0.3, 0.3, 0.8),
      s(-20.2, 2.0, 0.55, 0.6),
      s(-15.5, 3.2, 1.05, 1.15),
      s(-12.2, 3.4, 1.35, 1.35),
      s(-11.6, 2.7, 1.2, 1.25),
      s(-10.4, 1.9, 1.0, 1.0),
    ]),
  );
  add(loft([s(-18, 1.0, 1.0, 0.2), s(-15, 1.5, 1.55, 0.2), s(-12, 1.6, 1.8, 0.2), s(-11.2, 1.1, 1.3, 0.2)]));
  // The bridge stands on it.
  const tower = loft([
    s(-14.6, 0.75, 2.0, 0, 0.3, 0.8),
    s(-14.2, 0.95, 2.5, 0, 0.3, 0.75),
    s(-13.0, 1.0, 2.6, 0, 0.3, 0.75),
    s(-12.2, 0.7, 2.1, 0, 0.3, 0.75),
  ]);
  add(tower);
  const eyes = new Mesh(new BoxGeometry(1.5, 0.12, 0.05), new MeshBasicMaterial({ color: new Color(4, 3, 1.8) }));
  eyes.position.set(0, 2.2, -14.45);
  eyes.rotation.x = 0.68;
  ship.add(eyes);
  // The neck, dark and full of pipes.
  const neck = add(loft([s(-11, 1.25, 0.95, 0.95, 0.5), s(1.4, 1.25, 0.95, 0.95, 0.5)]), dark);
  for (const [x, y] of [
    [1.15, 0.8],
    [-1.15, 0.8],
    [1.15, -0.8],
    [-1.15, -0.8],
  ] as const) {
    const pipe = new CylinderGeometry(0.22, 0.22, 12, 12).rotateX(Math.PI / 2).translate(x, y, -4.8);
    add(pipe.toNonIndexed(), small);
  }
  // The ring and its spokes.
  const rim = ring(RING.r, 0.95, 0.55, 72).translate(0, 0, RING.z);
  add(rim, plating({ ...base, stripe: [0, 0, 0], windows: 0.75, cell: 0.8 }));
  busy(rim, 900, 0.16);
  add(ring(1.7, 1.15, 0.35, 32).translate(0, 0, RING.z), dark);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const spoke = loft([s(1.2, 0.34, 0.34, 0.34), s(RING.r - 0.3, 0.26, 0.26, 0.26)])
      .rotateY(Math.PI / 2)
      .rotateZ(a)
      .translate(0, 0, RING.z);
    add(spoke, small);
  }
  // The hangar block, open on both sides.
  const { z, long, high, x } = HANGAR;
  const [z0, z1] = [z - long / 2, z + long / 2];
  add(loft([s(1.0, 1.7, 1.3, 1.3), s(1.7, 3.2, 1.9, 1.8), s(z0, 3.5, 2.05, 1.9)]));
  add(loft([s(z1, 3.5, 2.05, 1.9), s(8.2, 3.5, 2.05, 1.9), s(8.8, 2.8, 1.7, 1.6)]));
  const roof = (g: BufferGeometry, y: number) => add(g.translate(0, y, 0));
  const lid = loft([s(z0, 3.5, 0.62, 0.62, 0.2), s(z1, 3.5, 0.62, 0.62, 0.2)]);
  roof(lid.clone(), 1.43);
  roof(lid.clone().scale(1, 0.95, 1), -1.36);
  const open = new MeshBasicMaterial({ visible: false });
  const hall = new Mesh(new BoxGeometry(6.7, high * 1.35, long), [open, open, inside, inside, inside, inside]);
  hall.position.set(0, 0.02, z);
  ship.add(hall);
  const lamps = new MeshBasicMaterial({ color: new Color(6, 4.4, 2.6) });
  for (let i = 0; i < 5; i++)
    for (const side of [-1, 1]) {
      const strip = new Mesh(new BoxGeometry(1.6, 0.05, 0.1), lamps);
      strip.position.set(side * (x - 1.0), 0.78, z0 + ((i + 0.5) / 5) * long);
      ship.add(strip);
    }
  // Boats on their stands.
  for (const side of [-1, 1])
    for (const at of [-1.2, 0.3]) {
      const b = loft([s(-0.65, 0.08, 0.05, 0.08), s(-0.1, 0.19, 0.16, 0.13), s(0.5, 0.17, 0.14, 0.11)]).rotateY((side * -Math.PI) / 2);
      add(b.translate(side * 2.6, -0.5, z + at + 0.4), small);
    }
  // The engines.
  const back = add(
    loft([s(8.6, 2.6, 1.6, 1.6), s(9.6, 4.3, 2.4, 2.4, 0.4, 0.62), s(15.6, 4.6, 2.6, 2.6, 0.4, 0.62), s(17, 3.7, 2.1, 2.2, 0.4, 0.62)]),
  );
  for (const side of [-1, 1]) {
    const pod = loft([
      { z: 8.6, w: 0.5, t: 0.6, b: 0.6, x: side * 5.0 },
      { z: 10, w: 1.05, t: 1.25, b: 1.25, x: side * 5.2 },
      { z: 15.5, w: 1.05, t: 1.25, b: 1.25, x: side * 5.2 },
      { z: 17.6, w: 0.7, t: 0.8, b: 0.8, x: side * 5.1 },
    ]);
    add(pod);
    busy(pod, 260, 0.2);
  }
  for (const [ex, ey] of ENGINES) {
    const bell = new LatheGeometry(
      [
        [0.5, 0],
        [0.75, 0.5],
        [1.0, 1.4],
        [1.08, 2.2],
        [1.0, 2.2],
        [0.9, 1.4],
        [0.6, 0.5],
      ].map(([a, b]) => new Vector2(a, b)),
      40,
    );
    bell.rotateX(Math.PI / 2).translate(ex, ey, TAIL - 2.4);
    const m = plating({ ...base, color: '#3c3f45', cell: 0.35, windows: 0, stripe: [0, 0, 0] });
    m.side = DoubleSide;
    add(bell.toNonIndexed(), m);
    const hot = new Mesh(
      new CylinderGeometry(0.85, 0.6, 0.1, 40).rotateX(Math.PI / 2),
      new MeshBasicMaterial({ color: new Color(3, 7, 13).multiplyScalar(engines) }),
    );
    hot.position.set(ex, ey, TAIL - 1.6);
    ship.add(hot);
  }
  // Masts and dishes, so that its size can be read.
  for (const [mx, my, mz, l] of [
    [0.4, 1.6, -12.8, 2.6],
    [-0.5, 1.6, -12.6, 1.9],
    [0, 1.9, 7, 1.6],
    [1.4, 2.4, 13, 2.2],
    [-1.6, 2.4, 11.5, 1.5],
  ] as const) {
    add(new CylinderGeometry(0.015, 0.05, l, 6).translate(mx, my + 0.9 + l / 2 - 0.3, mz).toNonIndexed(), small);
  }
  const calm = (p: Vector3) => (Math.abs(p.y - 0.42) < 0.3 ? 0.12 : 0.9);
  busy(head, 700, 0.17, calm);
  busy(neck, 900, 0.22);
  busy(back, 1300, 0.24, calm);
  busy(tower, 90, 0.1);
  // A trench of machinery along the back of the hangar and the engines.
  const trench = add(loft([s(2, 0.9, 2.35, 0), s(16, 1.1, 2.95, 0)]), dark);
  busy(trench, 700, 0.2);
  return ship;
}
