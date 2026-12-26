import {
  type BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { clutter, loft, type Paint, plating } from './hull';

/**
 * The enemy: a claw six kilometres across, black, with a fire held between its arms. One unit is 10 m. It lies in the
 * xy plane, open toward -y, and its front is +z.
 */
export const CLAW = { r: 230, open: 0.52, thick: 44 } as const;

/** Moves a part whose length lies along z to a place on the claw: angle from the top, and distance from the middle. */
const onArc = (g: BufferGeometry, a: number, r: number, twist = 0) => {
  const way = new Vector3(Math.sin(a), Math.cos(a), 0);
  const run = new Vector3(Math.cos(a), -Math.sin(a), 0);
  // The part's top looks outward, its side toward the front.
  const m = new Matrix4().makeBasis(new Vector3().crossVectors(way, run), way, run);
  return g.applyMatrix4(
    new Matrix4()
      .setPosition(way.multiplyScalar(r))
      .multiply(m)
      .multiply(new Matrix4().makeRotationX(twist)),
  );
};

export function enemyShip(): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'enemy-ship'));
  const red = new Color(9, 0.9, 0.35);
  const base: Paint = {
    ...{ color: '#54525f', cell: 11, rough: 0.42, metal: 0.55, wear: 0.6 },
    ...{ windows: 0.16, windowColor: red },
  };
  const skin = plating(base);
  const inner = plating({ ...base, color: '#2a2830', cell: 5, windows: 0.5 });
  const bits = plating({ ...base, color: '#403e49', cell: 3, windows: 0 });
  const fire = new MeshBasicMaterial({ color: new Color(10, 1.3, 0.35) });
  const add = (g: BufferGeometry, m: Mesh['material'] = skin) => {
    ship.add(new Mesh(g, m));
    return g;
  };
  const { r, open, thick } = CLAW;
  const end = Math.PI - open;
  const n = 23;
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = side * (t + 0.5 / n) * end;
      const full = (1 - t ** 1.7) * 0.94 + 0.06;
      const long = ((end * r) / n) * 1.32;
      const w = thick * full * (0.8 + 0.12 * Math.cos(i * 2.1));
      const h = thick * full * 1.15;
      // Shells that lie over one another like the plates of a crayfish, each standing up at its hind end.
      const shell = loft([
        { z: -0.5 * long, w: w * 0.8, t: h * 0.72, b: h * 0.62, cut: 0.5, slope: 0.42 },
        { z: 0.28 * long, w: w * 1.0, t: h * 1.02, b: h * 0.7, cut: 0.5, slope: 0.42 },
        { z: 0.5 * long, w: w * 0.92, t: h * 1.1, b: h * 0.6, cut: 0.5, slope: 0.3 },
      ]);
      if (side > 0) shell.applyMatrix4(new Matrix4());
      const g = add(onArc(side > 0 ? shell : flip(shell), a, r, 0));
      if (full > 0.12) ship.add(clutter(g, bits, rng, Math.round(170 * full), 3.2 * full + 0.8));
      // Its core shows between the shells and along the inner side.
      add(
        onArc(
          loft([z(-0.52 * long, w * 0.55, h * 0.45), z(0.52 * long, w * 0.55, h * 0.45)]),
          a,
          r - h * 0.42,
        ),
        inner,
      );
      if (full > 0.15) {
        // Fire inside it shows through gills, a few to each shell and never the same.
        const gills = 5;
        for (let k = 0; k < gills; k++) {
          if (rng.float() < 0.35) continue;
          const slit = loft(
            [z(-0.3, w * 0.05, 0), z(0.3, w * 0.05, 0)].map((q) => ({
              ...q,
              t: h * rng.range(0.05, 0.16),
              b: h * rng.range(0.05, 0.2),
            })),
          );
          slit.scale(1, 1, 3.2).translate(0, 0, ((k + 0.5) / gills - 0.5) * long * 0.9);
          for (const face of [-1, 1])
            add(onArc(slit.clone().translate(face * w * 0.53, 0, 0), a, r - h * 0.66), fire);
        }
      }
      // Spines on the outside, swept back, and teeth on the inside.
      if (i % 3 === 1 && i < n - 2) {
        const l = (46 + 60 * rng.float()) * (0.35 + full);
        const spine = loft([
          { z: 0, w: 5 * full + 1.5, t: 15 * full + 2, b: 15 * full + 2, cut: 0.6, slope: 0.4 },
          {
            z: l * 0.5,
            w: 3.4 * full + 0.8,
            t: 7 * full + 1,
            b: 9 * full + 1,
            cut: 0.6,
            slope: 0.4,
            y: l * 0.05,
          },
          { z: l, w: 0.3, t: 0.4, b: 0.4, y: l * 0.2 },
        ]).applyMatrix4(new Matrix4().makeRotationX(-0.95));
        add(onArc(side > 0 ? spine : flip(spine), a, r + h * 0.75));
      }
      if (i % 4 === 2 && i > 4 && i < n - 3) {
        const l = 58 * (0.4 + full);
        const tooth = loft([
          { z: 0, w: 4 * full + 1, t: 9 * full + 1, b: 9 * full + 1, cut: 0.6, slope: 0.5 },
          { z: l, w: 0.3, t: 0.4, b: 0.4 },
        ]).applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2 - 0.35));
        add(onArc(side > 0 ? tooth : flip(tooth), a, r - h * 0.5), inner);
      }
    }
  // The body at the crown of the claw: a long blade that points at you, with a crest.
  const blade = add(
    loft([
      { z: -210, w: 8, t: 10, b: 8, cut: 0.6, slope: 0.3 },
      { z: -120, w: 40, t: 46, b: 34, cut: 0.6, slope: 0.34 },
      { z: 20, w: 56, t: 62, b: 44, cut: 0.6, slope: 0.34 },
      { z: 90, w: 44, t: 44, b: 38, cut: 0.6, slope: 0.34 },
      { z: 220, w: 5, t: 5, b: 9, cut: 0.6, slope: 0.4, y: -26 },
    ]).translate(0, r + 6, 0),
  );
  ship.add(clutter(blade, bits, rng, 1500, 5));
  for (const [x, tall, back] of [
    [0, 150, -60],
    [-26, 96, -80],
    [26, 96, -80],
  ] as const) {
    const crest = loft([
      { z: 0, w: 3.5, t: 34, b: 34, cut: 0.6, slope: 0.4 },
      { z: tall, w: 0.5, t: 3, b: 3, y: back * 0.6 },
    ]).applyMatrix4(new Matrix4().makeRotationX(-Math.PI / 2));
    add(crest.translate(x, r + 45, back * 0.4));
  }
  // What it holds: a stem down from the crown, and the fire at its end.
  add(
    loft([
      { z: 0, w: 20, t: 20, b: 20, cut: 0.6, slope: 0.5 },
      { z: 120, w: 9, t: 9, b: 9, cut: 0.6, slope: 0.5 },
      { z: 190, w: 15, t: 15, b: 15, cut: 0.6, slope: 0.5 },
    ])
      .applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
      .translate(0, r - 20, 0),
    inner,
  );
  const heart = new Mesh(
    new SphereGeometry(16, 40, 24),
    new MeshBasicMaterial({ color: new Color(16, 3.2, 1.0) }),
  );
  heart.userData.isLight = true;
  ship.add(heart);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    const prong = loft([
      { z: 0, w: 3, t: 4, b: 4, cut: 0.6, slope: 0.5, y: 13 },
      { z: 26, w: 3, t: 3, b: 5, cut: 0.6, slope: 0.5, y: 27 },
      { z: 50, w: 0.4, t: 0.5, b: 0.5, y: 14 },
    ])
      .applyMatrix4(new Matrix4().makeRotationZ(a))
      .applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
      .translate(0, 28, 0);
    add(prong, inner);
  }
  return ship;
}
const z = (at: number, w: number, h: number) => ({ z: at, w, t: h, b: h, cut: 0.5, slope: 0.6 });
/** The same part, seen in a mirror across its length, with its faces still looking out. */
function flip(g: BufferGeometry): BufferGeometry {
  g.scale(1, 1, -1);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i += 3) {
    const [a, b] = [
      new Vector3().fromBufferAttribute(at, i + 1),
      new Vector3().fromBufferAttribute(at, i + 2),
    ];
    at.setXYZ(i + 1, b.x, b.y, b.z);
    at.setXYZ(i + 2, a.x, a.y, a.z);
  }
  g.computeVertexNormals();
  return g;
}
