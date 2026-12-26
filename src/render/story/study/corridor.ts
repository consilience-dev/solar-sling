import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { patch } from './develop';
import { block, clutter, type Paint, plating } from './hull';

/** What an instrument shows: an alarm, or what is left of the ship's own readings. */
function readout(rng: Rng, alarm: boolean): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = alarm ? '#2a0504' : '#04141a';
  g.fillRect(0, 0, 192, 192);
  g.fillStyle = g.strokeStyle = alarm ? '#ff4a30' : '#5ad0ee';
  g.lineWidth = 7;
  if (alarm) {
    g.beginPath();
    g.moveTo(96, 24);
    g.lineTo(156, 122);
    g.lineTo(36, 122);
    g.closePath();
    g.stroke();
    g.fillRect(91, 58, 10, 32);
    g.fillRect(91, 98, 10, 10);
  } else {
    g.beginPath();
    for (let x = 14; x < 180; x += 6)
      g.lineTo(x, 70 + rng.range(-40, 40) * Math.exp(-(((x - 100) / 50) ** 2)));
    g.stroke();
  }
  for (let y = 140; y < 184; y += 13) g.fillRect(16, y, 40 + rng.float() * 116, 5);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A passage in the ship's ring, in metres. It runs along z, its floor is y = 0. */
export const HALL = { wide: 1.4, high: 2.55, cut: 0.55, from: 5, to: -18, rib: 2.3 } as const;
export const BEACONS: readonly [number, number, number][] = [
  [1.22, 2.12, 0.35],
  [-1.22, 2.12, -4.25],
  [1.22, 2.12, -8.85],
];

export function corridor(rng: Rng): Group {
  const hall = new Group();
  const base: Paint = {
    color: '#8b9096',
    cell: 1.15,
    fine: 0.1,
    rough: 0.4,
    metal: 0.2,
    wear: 0.5,
  };
  const wall = plating(base);
  const floor = plating({
    ...base,
    color: '#4a4e55',
    cell: 0.75,
    fine: 0.3,
    rough: 0.34,
    wear: 0.8,
  });
  const dark = plating({ ...base, color: '#3a3d44', cell: 0.5, rough: 0.5 });
  const orange = plating({ ...base, color: '#a8441a', cell: 0.8 });
  const rubber = patch(new MeshStandardMaterial({ color: '#15161a', roughness: 0.55 }));
  const add = (g: BufferGeometry, m: Mesh['material'], light = false) => {
    const mesh = new Mesh(g, m);
    mesh.userData.isLight = light;
    hall.add(mesh);
    return mesh;
  };
  const cube = (
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    m: Mesh['material'],
    light = false,
    lean = 0,
  ) =>
    add(
      (light ? new BoxGeometry(1, 1, 1) : block()).scale(w, h, l).rotateZ(lean).translate(x, y, z),
      m,
      light,
    );
  const { wide: w, high: h, cut: c, from, to, rib } = HALL;
  const long = from - to;
  const mid = (from + to) / 2;
  const slope = Math.PI / 4;
  const t = 0.1;
  cube(w * 2 + 0.4, t, long, 0, -t / 2, mid, floor);
  cube(w * 2, t, long, 0, h + t / 2, mid, dark);
  for (const side of [-1, 1]) {
    // The lower and upper corners are cut.
    cube(
      t,
      c * 1.5,
      long,
      side * (w - c / 2 + 0.05),
      h - c / 2 + 0.05,
      mid,
      wall,
      false,
      side * slope,
    );
    cube(t, 0.5, long, side * (w - 0.1), 0.14, mid, dark, false, side * -0.5);
    if (side > 0) cube(t, h, long, w + t / 2, h / 2, mid, wall);
    else {
      // Windows on this side, one between each two ribs.
      cube(t, 0.95, long, -w - t / 2, 0.475, mid, wall);
      cube(t, 0.6, long, -w - t / 2, h - 0.3, mid, wall);
    }
    // A hand rail, and a line of light along the floor, broken in places.
    add(
      new CylinderGeometry(0.022, 0.022, long, 10)
        .rotateX(Math.PI / 2)
        .translate(side * (w - 0.1), 0.98, mid)
        .toNonIndexed(),
      rubber,
    );
    for (let z = from; z > to; z -= 0.6)
      if (rng.float() > 0.25)
        cube(
          0.02,
          0.025,
          0.5,
          side * (w - 0.2),
          0.05,
          z,
          new MeshBasicMaterial({ color: new Color(2.6, 0.22, 0.12) }),
          true,
        );
  }
  for (let i = 0; ; i++) {
    const z = 4 - i * rib;
    if (z < to) break;
    const d = 0.26;
    cube(0.24, h - c, d, w - 0.05, (h - c) / 2 + 0.05, z, dark);
    cube(0.24, h - c, d, -w + 0.05, (h - c) / 2 + 0.05, z, dark);
    cube(2 * (w - c), 0.2, d, 0, h - 0.06, z, dark);
    for (const side of [-1, 1]) {
      cube(
        0.2,
        c * 1.55,
        d,
        side * (w - c / 2 - 0.02),
        h - c / 2 - 0.02,
        z,
        dark,
        false,
        side * slope,
      );
      cube(0.05, 0.5, d + 0.03, side * (w - 0.18), 1.35, z, orange);
    }
    if (i % 2 === 0)
      cube(
        0.5,
        0.035,
        1.1,
        0,
        h - 0.02,
        z - rib / 2,
        new MeshBasicMaterial({
          color: i === 0 ? new Color(5, 5.6, 6.4) : new Color(0.05, 0.05, 0.06),
        }),
        true,
      );
    // Lockers and boxes of instruments on the wall without windows.
    const kind = rng.int(0, 2);
    if (kind === 0) {
      cube(0.16, 1.5, 0.75, w - 0.05, 1.1, z - 0.75, orange);
      cube(0.16, 1.5, 0.75, w - 0.05, 1.1, z - 1.55, wall);
    } else {
      cube(0.14, 0.62, 1.2, w - 0.04, 1.45, z - 1.15, dark);
      for (let k = 0; k < 3; k++) {
        const pane = add(
          new PlaneGeometry(0.3, 0.2 + 0.2 * rng.float()).rotateY(-Math.PI / 2),
          new MeshBasicMaterial({
            map: readout(rng, rng.float() < 0.7),
            color: new Color(2.2, 2.2, 2.2),
          }),
          true,
        );
        pane.position.set(w - 0.118, 1.47 + 0.06 * rng.float(), z - 0.8 - k * 0.36);
      }
    }
  }
  // Pipes and cables under the roof. Some have come down.
  for (const [x, y, r] of [
    [0.42, h - 0.12, 0.05],
    [0.55, h - 0.1, 0.035],
    [-0.45, h - 0.12, 0.06],
    [-0.62, h - 0.16, 0.03],
  ] as const)
    add(
      new CylinderGeometry(r, r, long, 14)
        .rotateX(Math.PI / 2)
        .translate(x, y, mid)
        .toNonIndexed(),
      dark,
    );
  for (let i = 0; i < 11; i++) {
    const [x, z, l] = [rng.range(-0.8, 0.8), rng.range(-13, 1), rng.range(0.25, 0.95)];
    const line = new CatmullRomCurve3([
      new Vector3(x, h - 0.05, z),
      new Vector3(x + rng.range(-0.1, 0.1), h - l * 0.7, z + rng.range(0, 0.2)),
      new Vector3(x + rng.range(-0.3, 0.3), h - l, z + rng.range(0.1, 0.5)),
      i % 2
        ? new Vector3(x + rng.range(-0.4, 0.4), h - 0.05, z + rng.range(0.6, 1))
        : new Vector3(x + 0.1, h - l * 1.25, z + 0.3),
    ]);
    add(new TubeGeometry(line, 40, rng.range(0.008, 0.018), 8), rubber);
  }
  for (let i = 0; i < 70; i++) {
    const k = rng.range(0.015, 0.09);
    const bit = block()
      .scale(k, k * 0.25, k * rng.range(1, 2.6))
      .rotateY(rng.range(0, 6))
      .rotateX(rng.range(-0.2, 0.2));
    add(bit.translate(rng.range(-1.1, 1.1), k * 0.15, rng.range(-12, 0.5)), i % 3 ? wall : dark);
  }
  const loose = cube(0.6, 0.03, 1.1, 0.72, h - 0.45, -2.6, wall);
  loose.geometry
    .translate(-0.72, -(h - 0.45), 2.6)
    .rotateZ(-0.9)
    .rotateX(0.2)
    .translate(0.72, h - 0.42, -2.6);
  // The end: a bulkhead door that has jammed half shut.
  cube(1.0, h, 0.2, -1.05, h / 2, to + 1.5, orange);
  cube(1.0, h, 0.2, 1.3, h / 2, to + 1.5, orange);
  for (const [x, y, z] of BEACONS) {
    add(
      new CylinderGeometry(0.085, 0.1, 0.07, 20)
        .rotateZ(Math.PI / 2)
        .translate(x + Math.sign(x) * 0.02, y, z)
        .toNonIndexed(),
      rubber,
    );
    add(
      new SphereGeometry(0.07, 20, 14).translate(x - Math.sign(x) * 0.03, y, z),
      new MeshBasicMaterial({ color: new Color(16, 0.9, 0.5) }),
      true,
    );
    add(
      new TorusGeometry(0.085, 0.01, 8, 24)
        .rotateY(Math.PI / 2)
        .translate(x - Math.sign(x) * 0.05, y, z),
      rubber,
    );
  }
  hall.add(
    clutter(
      new BoxGeometry(0.02, h * 0.8, long).toNonIndexed().translate(w, h * 0.55, mid),
      dark,
      rng,
      260,
      0.06,
      (_, n) => (n.x < -0.5 ? 1 : 0),
    ),
  );
  return hall;
}
