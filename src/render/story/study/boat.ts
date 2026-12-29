import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { patch } from './develop';
import { emblem } from './emblem';
import { clutter, loft, type Paint, plating, type Section, sleek } from './hull';

/** The boat they get away in: 14 m, one unit is 1 m, its nose toward -z. Two seats behind glass, four engines on short arms. */
export const NOZZLES: readonly [number, number, number][] = [
  [-3.1, 0.75, 5.1],
  [3.1, 0.75, 5.1],
  [-3.1, -0.75, 5.1],
  [3.1, -0.75, 5.1],
];
const s = (z: number, w: number, t: number, b: number, cut = 0.45, slope = 0.62): Section => ({
  ...{ z, w, t, b, cut, slope },
});

export function boat(seed = 0): Group {
  const ship = new Group();
  const rng = makeRng(derive(seed, 'boat'));
  const base: Paint = {
    ...{ color: '#b3b5b8', cell: 0.85, rough: 0.42, metal: 0.35, wear: 0.7 },
    ...{ stripe: [0.12, 0.13, 1], trim: '#c04a18' },
  };
  const plain: Paint = { ...base, stripe: [0, 0, 0] };
  const pale = plating(base);
  const dark = plating({ ...plain, color: '#484c53', cell: 0.35 });
  const small = plating({ ...plain, color: '#6d7178', cell: 0.25 });
  const orange = plating({ ...plain, color: '#b5481b', cell: 0.6 });
  const add = (g: BufferGeometry, m: Mesh['material'] = pale) => {
    ship.add(new Mesh(g, m));
    return g;
  };
  const busy = (g: BufferGeometry, n: number, size: number, keep?: Parameters<typeof clutter>[5]) =>
    ship.add(clutter(g, small, rng, n, size, keep));
  // The body: a chin and a brow with the glass between them.
  add(
    sleek([
      s(-6.6, 0.55, -0.12, 0.62, 0.4, 0.8),
      s(-6.2, 0.85, 0.02, 0.8, 0.4, 0.8),
      s(-4.2, 1.35, 0.3, 1.05),
      s(-2.0, 1.6, 0.42, 1.2),
      s(-0.8, 1.7, 0.5, 1.25),
    ]),
  );
  const back = add(
    sleek([
      s(-1.0, 1.72, 1.52, 1.25),
      s(-0.5, 1.85, 1.72, 1.3),
      s(2.6, 1.9, 1.75, 1.3),
      s(4.0, 1.7, 1.5, 1.15),
      s(4.8, 1.2, 1.0, 0.8),
    ]),
  );
  add(
    sleek([s(-0.2, 0.8, 1.98, 0), s(0.2, 0.95, 2.1, 0), s(3.0, 0.9, 2.05, 0), s(4.2, 0.5, 1.6, 0)]),
    orange,
  );
  busy(back, 240, 0.15, (p) => (Math.abs(p.y - 0.12) < 0.35 ? 0 : 0.8));
  // Glass and its frame.
  const cab = [
    { z: -5.4, w: 0.72, y: 0.12, h: 0.1 },
    { z: -4.1, w: 1.08, y: 0.3, h: 0.62 },
    { z: -2.4, w: 1.22, y: 0.4, h: 1.12 },
    { z: -0.95, w: 1.26, y: 0.45, h: 1.2 },
  ].map((c) => ({ z: c.z, w: c.w, t: c.y + c.h, b: -c.y + 0.12, cut: 0.1, slope: 0.62 }));
  const glass = new Mesh(
    loft(cab),
    patch(
      new MeshPhysicalMaterial({
        ...{ color: '#000000', roughness: 0.04, metalness: 0, transparent: true, ior: 1.9 },
        ...{ blending: AdditiveBlending, depthWrite: false, envMapIntensity: 2.5 },
      }) as MeshStandardMaterial,
    ),
  );
  glass.renderOrder = 5;
  ship.add(glass);
  const rod = (a: number[], b: number[], r = 0.055) => {
    const [x, y, z] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const g = new CylinderGeometry(r, r, Math.hypot(x, y, z), 8).toNonIndexed();
    const m = new Mesh(g, dark);
    m.position.set((a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2);
    m.quaternion.setFromUnitVectors(m.up.clone(), m.up.clone().set(x, y, z).normalize());
    ship.add(m);
  };
  const corners = cab.map((c) => {
    const low = c.t - (c.w - c.w * c.slope) * c.cut * 1.4;
    return [
      [c.w * c.slope, c.t, c.z],
      [c.w, Math.min(low, -c.b + 0.05), c.z],
      [-c.w, Math.min(low, -c.b + 0.05), c.z],
      [-c.w * c.slope, c.t, c.z],
    ];
  });
  corners.forEach((c, i) => {
    rod(c[0]!, c[3]!);
    rod(c[0]!, c[1]!);
    rod(c[3]!, c[2]!);
    if (i) for (const k of [0, 1, 2, 3]) rod(corners[i - 1]![k]!, c[k]!, k % 3 ? 0.075 : 0.055);
  });
  // Two in the cabin, helmets on, lit by their instruments.
  const suit = patch(new MeshStandardMaterial({ color: '#23262d', roughness: 0.7 }));
  const helmet = patch(new MeshStandardMaterial({ color: '#d9d6cc', roughness: 0.3 }));
  const visor = patch(
    new MeshStandardMaterial({ color: '#0b0d12', roughness: 0.05, metalness: 0.8 }),
  );
  for (const [x, z] of [
    [-0.42, -2.9],
    [0.42, -2.5],
  ] as const) {
    add(new CapsuleGeometry(0.25, 0.35, 6, 20).scale(1.15, 1, 0.8).translate(x, 0.5, z), suit);
    add(new SphereGeometry(0.21, 32, 24).translate(x, 1.02, z), helmet);
    add(
      new SphereGeometry(0.185, 32, 24).scale(0.92, 0.72, 1).translate(x, 1.02, z - 0.055),
      visor,
    );
    add(
      new CylinderGeometry(0.33, 0.36, 1.1, 4, 1)
        .rotateY(Math.PI / 4)
        .scale(1, 1, 0.3)
        .translate(x, 0.65, z + 0.33),
      dark,
    );
  }
  const panel = new Mesh(
    new PlaneGeometry(1.5, 0.35),
    new MeshBasicMaterial({ color: new Color(0.16, 0.55, 0.8), side: DoubleSide }),
  );
  panel.position.set(0, 0.42, -3.75);
  panel.rotation.x = 0.7;
  panel.userData.isLight = true;
  ship.add(panel);
  // Arms with two engines each, one over the other.
  for (const side of [-1, 1]) {
    add(
      loft([
        s(0.8, 0.16, 0.9, 0.9, 0.5, 0.7),
        s(1.2, 0.24, 1.25, 1.25, 0.5, 0.7),
        s(4.2, 0.24, 1.2, 1.2, 0.5, 0.7),
        s(4.7, 0.16, 0.8, 0.8, 0.5, 0.7),
      ])
        .rotateZ(Math.PI / 2)
        .translate(side * 2.3, 0.1, 0),
      dark,
    );
    for (const up of [-1, 1]) {
      const pod = add(
        sleek([
          s(0.2, 0.28, 0.28, 0.28, 0.6, 0.5),
          s(0.5, 0.48, 0.48, 0.48, 0.6, 0.5),
          s(2.0, 0.62, 0.62, 0.62, 0.6, 0.5),
          s(3.9, 0.6, 0.6, 0.6, 0.6, 0.5),
          s(4.3, 0.46, 0.46, 0.46, 0.6, 0.5),
        ]).translate(side * 3.1, up * 0.75, 0),
        up > 0 ? pale : small,
      );
      busy(pod, 70, 0.11);
      const mouth = new CylinderGeometry(0.3, 0.3, 0.04, 24)
        .rotateX(Math.PI / 2)
        .translate(side * 3.1, up * 0.75, 0.19);
      add(mouth, visor);
    }
  }
  for (const [x, y, z] of NOZZLES) {
    const m = plating({ ...plain, color: '#33363c', cell: 0.2 });
    m.side = DoubleSide;
    add(
      new LatheGeometry(
        [
          [0.3, -0.8],
          [0.44, -0.3],
          [0.5, 0.05],
          [0.45, 0.05],
          // Its bend lies elsewhere than the one outside: where two lie side by side, the light inside shows as dots.
          [0.37, -0.22],
          [0.2, -0.8],
        ].map(([a, b]) => new Vector2(a, b)),
        32,
      )
        .rotateX(Math.PI / 2)
        .toNonIndexed()
        .translate(x, y, z - 0.1),
      m,
    );
    const hot = new Mesh(
      new CylinderGeometry(0.36, 0.36, 0.05, 24).rotateX(Math.PI / 2),
      new MeshBasicMaterial({ color: new Color(4, 9, 16) }),
    );
    hot.position.set(x, y, z - 0.35);
    hot.userData.isLight = true;
    ship.add(hot);
  }
  // Hatches: one in each side, a round one below. Each a dark gap with a door in it, and a bar to pull.
  for (const side of [-1, 1]) {
    const door = (w: number, h: number, thick: number, y: number, m: Mesh['material']) => {
      const g = new BoxGeometry(thick, h, w).toNonIndexed().translate(0, y, 0);
      add(g.rotateZ(side * 0.2).translate(side * 1.8, 0.35, 0.35), m);
    };
    door(1.02, 1.5, 0.12, 0, dark);
    door(0.86, 1.32, 0.18, 0, pale);
    door(0.5, 0.06, 0.26, 0.1, orange);
  }
  for (const [r, thick, m] of [
    [0.62, 0.1, dark],
    [0.5, 0.18, pale],
    [0.12, 0.26, orange],
  ] as const)
    add(new CylinderGeometry(r, r, thick, 28).toNonIndexed().translate(0, -1.3, 0.6), m);
  // Runners to land on, folded; lamps in the nose; the sign and a number.
  for (const side of [-1, 1]) {
    add(
      loft([s(-3, 0.1, 0.1, 0.1), s(3.4, 0.12, 0.12, 0.12)]).translate(side * 1.15, -1.42, 0),
      dark,
    );
    const lamp = new Mesh(
      new SphereGeometry(0.11, 16, 12),
      new MeshBasicMaterial({ color: new Color(12, 11, 9) }),
    );
    lamp.position.set(side * 0.5, -0.32, -6.52);
    lamp.userData.isLight = true;
    ship.add(lamp);
    const sign = new Mesh(
      new PlaneGeometry(0.95, 0.95),
      patch(
        new MeshStandardMaterial({
          map: emblem('#22252b', '#c04a18'),
          transparent: true,
          roughness: 0.6,
        }),
      ),
    );
    sign.position.set(side * 1.905, 0.75, 1.7);
    sign.rotation.y = (side * Math.PI) / 2;
    sign.rotation.order = 'YXZ';
    sign.rotation.x = -0.33;
    sign.position.x = side * 1.72;
    ship.add(sign);
  }
  return ship;
}
