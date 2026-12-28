import { CatmullRomCurve3, Group, Mesh, Quaternion, TubeGeometry, Vector3 } from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { SHOT, TANK, WHEN } from './script';

/** What a ship leaves behind that is not plates: bent girders, ribs with rags of skin on them, and cables. */
const TUNING = {
  kinds: { skins: 6, girders: 7, ribs: 6, cables: 5 },
  /** Pieces that fly off anywhere, and how fast. */
  many: 34,
  speed: [0.7, 5.5],
  spin: [0.05, 0.5],
  size: [0.7, 1.7],
  /** Pieces that drift through the last two pictures: when, and where they are then. */
  seen: [
    { at: SHOT.s60 + 1.9, place: [-62, 13, -30], size: 1.9 },
    { at: SHOT.s60 + 2.4, place: [-64, 27, -22], size: 1.5 },
    { at: SHOT.s60 + 1.5, place: [-55, 23, -34], size: 1.3 },
    { at: SHOT.s62 + 1.2, place: [-24, 6, -12], size: 1.5 },
    { at: SHOT.s62 + 2.6, place: [-33, 3, -9], size: 1.2 },
    { at: SHOT.s62 + 3, place: [-17, 14, 2], size: 1.6 },
    { at: SHOT.s64 + 2, place: [-30, 12, -72], size: 1.3 },
    { at: SHOT.s64 + 3.5, place: [-14, 4, -66], size: 1.7 },
    { at: SHOT.s64 + 1, place: [-44, 22, -58], size: 1.1 },
  ],
} as const;

type Rng = ReturnType<typeof makeRng>;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A girder of four rails, bent by the blast, with some of its crossbars gone. */
function girder(rng: Rng): Faces {
  const f = new Faces(false);
  const [long, wide, bays] = [rng.range(3.4, 7), rng.range(0.22, 0.42), rng.int(7, 12)];
  const [bx, by, kink] = [rng.normal() * 0.05, rng.normal() * 0.05, rng.range(0.3, 0.7)];
  const wring = rng.normal() * 0.9;
  const at = (k: number, i: number) => {
    const z = (k / bays - 0.5) * long;
    const past = Math.max(0, k / bays - kink) * long;
    const [sx, sy] = [i % 3 === 0 ? -1 : 1, i < 2 ? -1 : 1];
    // Wrung as well as bent.
    const a = wring * (k / bays) ** 2;
    const [px, py] = [sx * Math.cos(a) - sy * Math.sin(a), sx * Math.sin(a) + sy * Math.cos(a)];
    return v(
      px * wide + bx * z * z + past * past * bx * 5,
      py * wide + by * z * z - past * past * by * 6,
      z,
    );
  };
  const [ends, starts] = [0, 1].map(() =>
    [0, 1, 2, 3].map(() => rng.int(0, Math.ceil(bays * 0.45))),
  ) as [number[], number[]];
  for (let i = 0; i < 4; i++)
    for (let k = 0; k < bays; k++) {
      if (k < starts[i]! || k >= bays - ends[i]!) continue;
      strut(at(k, i), at(k + 1, i), 0.085, f, rng.range(0.5, 1));
      if (rng.float() < 0.3) {
        const up = at(k, i)
          .cross(at(k, (i + 1) % 4))
          .normalize();
        const q = [
          at(k, i),
          at(k + 1, i),
          at(k + 1, (i + 1) % 4),
          at(k, (i + 1) % 4).lerp(at(k, i), 0.4),
        ];
        f.slab(q, up, 0.05, 0.01, rng.range(0.35, 0.9));
      }
      if (rng.float() < 0.6) strut(at(k, i), at(k, (i + 1) % 4), 0.05, f, rng.range(0.4, 0.9));
      if (rng.float() < 0.45)
        strut(at(k, i), at(k + 1, (i + 1) % 4), 0.034, f, rng.range(0.4, 0.9));
    }
  return f;
}
/** Part of a rib of the hull, with rags of skin still on it. */
function rib(rng: Rng): Faces {
  const f = new Faces(false);
  const [r, turn, steps] = [rng.range(1.2, 2), rng.range(1.2, 2.4), 9];
  const at = (k: number, out: number, z: number) => {
    const a = (k / steps) * turn;
    return v(Math.cos(a) * (r + out), Math.sin(a) * (r + out) * 0.8, z + 0.16 * Math.sin(a * 3));
  };
  for (let k = 0; k < steps; k++) {
    for (const z of [-0.5, 0.45]) strut(at(k, 0, z), at(k + 1, 0, z), 0.07, f, rng.range(0.5, 1));
    if (rng.float() < 0.8) strut(at(k, 0, -0.5), at(k, 0, 0.45), 0.04, f, rng.range(0.4, 0.8));
    if (rng.float() < 0.35) continue;
    const [z0, z1] = [-0.5 - rng.float() * 0.7, 0.45 + rng.float() * 0.6];
    const q = [
      at(k, 0.08, z0),
      at(k + 0.96, 0.08, z0 + rng.normal() * 0.25),
      at(k + 0.96, 0.08 + rng.float() * 0.3, z1),
      at(k, 0.08, z1 + rng.normal() * 0.2),
    ];
    f.slab(q, at(k, 1, 0).setZ(0).normalize(), 0.06, 0.012, rng.range(0.35, 1));
  }
  return f;
}
/** A piece of the hull itself: plates that still hang on their frame, its edge torn. */
function skin(rng: Rng): Faces {
  const f = new Faces(false);
  const [long, wide, bend] = [rng.int(5, 8), rng.int(3, 5), rng.range(0.03, 0.09)];
  // Strakes of uneven width, each with its joints at other places.
  const edges = [0];
  for (let i = 0; i < wide; i++) edges.push(edges[i]! + rng.range(0.6, 1.4));
  const at = (i: number, k: number, out = 0) => {
    const [a, b] = [edges[Math.floor(i)]!, edges[Math.min(wide, Math.floor(i) + 1)]!];
    const x = (a + (b - a) * (i % 1) - edges[wide]! / 2) * 0.62;
    const z = (k - long / 2) * 0.62;
    return v(x, out - bend * x * x * 3 + bend * z * z * 0.6 + 0.05 * Math.sin(k * 2.1 + i), z);
  };
  const reach = Array.from({ length: wide }, () => [rng.float() * 2, long - rng.float() * 2.4]);
  for (let i = 0; i < wide; i++)
    for (let k = -rng.float() * 1.5, step = 0; k < long; k += step) {
      step = rng.range(0.9, 2.6);
      const [a, b] = [Math.max(k, reach[i]![0]!), Math.min(k + step - 0.025, reach[i]![1]!)];
      if (b - a < 0.15) continue;
      const lift = rng.float() < 0.2 ? rng.float() * 0.25 : 0;
      const tone = rng.range(0.8, 1.15);
      for (const s of [1, -1])
        f.slab(
          [at(i, a), at(i + 0.985, a, lift), at(i + 0.985, b, lift), at(i, b)],
          v(0, s, 0),
          0.05,
          0.012,
          s > 0 ? tone : tone * 0.4,
        );
    }
  for (let k = 0; k <= long; k += 1)
    for (let i = 0; i < wide; i++)
      if (rng.float() < 0.7) strut(at(i, k, -0.16), at(i + 1, k, -0.16), 0.06, f, 0.5);
  return f;
}
/** A cable that whips out and curls. */
function cable(rng: Rng): TubeGeometry {
  const p = v(0, 0, 0);
  const way = v(rng.normal(), rng.normal(), rng.normal()).normalize();
  const line = Array.from({ length: 9 }, () => {
    way.add(v(rng.normal(), rng.normal(), rng.normal()).multiplyScalar(0.5)).normalize();
    return p.addScaledVector(way, 0.75).clone();
  });
  return new TubeGeometry(new CatmullRomCurve3(line), 90, rng.range(0.022, 0.045), 6);
}

export interface Debris {
  group: Group;
  update(t: number): void;
}
export function debris(): Debris {
  const rng = makeRng(derive(0, 'attack-debris'));
  const steel = plating({ color: '#5b5d62', cell: 0.5, wear: 1, metal: 0.6, rough: 0.6 });
  steel.vertexColors = true;
  const rubber = plating({ color: '#17181b', cell: 0.6, wear: 0.4, metal: 0.1, rough: 0.7 });
  const { skins, girders, ribs, cables } = TUNING.kinds;
  const shapes = [
    ...Array.from({ length: skins }, () => ({ g: skin(rng).done(), m: steel })),
    ...Array.from({ length: girders }, () => ({ g: girder(rng).done(), m: steel })),
    ...Array.from({ length: ribs }, () => ({ g: rib(rng).done(), m: steel })),
    ...Array.from({ length: cables }, () => ({ g: cable(rng).toNonIndexed(), m: rubber })),
  ];
  const group = new Group();
  const pick = (range: readonly [number, number]) =>
    range[0] + (range[1] - range[0]) * rng.float() ** 1.6;
  const make = (go: Vector3, size: number, i: number) => {
    const { g, m } = shapes[i % shapes.length]!;
    const mesh = new Mesh(g, m);
    mesh.scale.setScalar(size);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const axis = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    const start = new Quaternion().setFromAxisAngle(axis.clone().cross(go).normalize(), i * 1.7);
    return { mesh, go, axis, start, spin: pick(TUNING.spin) };
  };
  const all = [
    ...Array.from({ length: TUNING.many }, (_, i) => {
      const way = v(rng.normal(), rng.normal(), rng.normal() * 1.3 - 0.3).normalize();
      return make(way.multiplyScalar(pick(TUNING.speed)), pick(TUNING.size), i);
    }),
    ...TUNING.seen.map(({ at, place, size }, i) =>
      make(
        v(...(place as readonly [number, number, number]))
          .sub(TANK)
          .divideScalar(at - WHEN.blast),
        size,
        // The first are pieces of hull, the rest what comes.
        i < 3 ? i : i * 5 + 1,
      ),
    ),
  ];
  const turn = new Quaternion();
  return {
    group,
    update(t) {
      const age = t - WHEN.blast;
      group.visible = age > 0;
      if (age <= 0) return;
      for (const { mesh, go, axis, start, spin } of all) {
        mesh.position.copy(TANK).addScaledVector(go, age);
        mesh.quaternion.copy(start).premultiply(turn.setFromAxisAngle(axis, spin * age));
      }
    },
  };
}
