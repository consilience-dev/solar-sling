import {
  type BufferGeometry,
  Group,
  type InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { alienMetal } from './alien';
import { KIND } from './look';
import { arm, armOf, LENS, NESTS } from './ring-arm';
import { BODY_NESTS, body, bodyOf, stem } from './ring-body';
import { eye } from './ring-eye';
import { box, gun, type Place, type Range, slab } from './ring-kit';
import { Skin } from './shell';

export { RING } from './ring-arm';

/**
 * The enemy in the new look: a ring of steel six kilometres across, a long body that holds it from above, a stem, and at its end a
 * ball with a fire in it. It lies in the same place as the claw before, and opens the same way. One unit is 10 m. It lies in the
 * xy plane, open toward -y, and its front is +z.
 */
const TUNING = {
  lamp: [7.5, 3.0, 0.62] as [number, number, number],
  /** How high the armour is that they are sunk in, on the arms and on the body, and how far apart two stand. */
  nest: { high: [-2.6, 5.6], apart: 5 },
  /** How far a weapon turns, how long it looks one way, and how much of that it takes to turn. */
  turn: { far: 1.3, each: 5.5, moves: 0.22 },
} as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** Its lamps, for the shader that draws them. */
export const RING_LIGHT = { lens: LENS, color: TUNING.lamp };

export interface Stand {
  at: Vector3;
  out: Vector3;
  ahead: Vector3;
}
/** Where each nest is, and in it each weapon. */
function nests(): { plate: Place; stands: Stand[]; spots: Range[] }[] {
  const { apart } = TUNING.nest;
  const all = [
    ...NESTS.map((k) => ({ k, place: armOf(k[0]), step: 1e-3, high: TUNING.nest.high[0] })),
    ...BODY_NESTS.map((k) => ({ k, place: bodyOf(k[0]), step: 0.1, high: TUNING.nest.high[1] })),
  ];
  return all.map(({ k: [, a, v, many], place, step, high }, n) => {
    const at = place(a, v, high);
    const ahead = place(a + step, v, high)
      .sub(at)
      .normalize();
    const across = place(a, v + 1e-3, high)
      .sub(at)
      .normalize();
    const out = ahead.clone().cross(across).normalize();
    if (out.dot(place(a, v, high + 1).sub(at)) < 0) out.negate();
    across.copy(out).cross(ahead);
    const plate: Place = (x, y, h) =>
      at.clone().addScaledVector(ahead, x).addScaledVector(across, y).addScaledVector(out, h);
    // One behind another in the trench, not quite in line.
    const spots = Array.from(
      { length: many },
      (_, i): Range => [apart * (i - (many - 1) / 2), 0.7 * Math.sin(n * 5 + i * 2.6)],
    );
    return {
      plate,
      spots,
      stands: spots.map(([x, y]) => ({ at: plate(x, y, -0.3), out, ahead })),
    };
  });
}

/** What a row of weapons stands on: a bridge in the trench, with a pit for each. */
function seat(to: Skin, plate: Place, spots: readonly Range[], lot: number) {
  const reach = (TUNING.nest.apart * spots.length) / 2 + 1.4;
  slab(to, plate, {
    rows: [
      [-reach, -1.6, 2],
      [-reach + 1.6, -3.6, 3.6],
      [reach - 2, -3.6, 3.6],
      [reach, -2, 1.4],
    ],
    ...{ lift: [-0.4, -0.4], deep: 5, bevel: 0.2, look: { lot, kind: KIND.coat, tone: 0.7 } },
  });
  for (const [x, y] of spots) {
    // A low, uneven rim round a dark well.
    const ring: Place = (a, r, h) => plate(x + Math.cos(a) * r, y + Math.sin(a) * r, h);
    const sides = 9;
    const around = Array.from({ length: sides + 1 }, (_, i) => (i / sides) * Math.PI * 2);
    const uneven = (i: number) => 1 + 0.13 * Math.sin((i % sides) * 2.3 + x);
    const line: Range[] = [
      [3.1, -0.45],
      [2.2, -0.2],
      [1.95, -0.2],
      [1.85, -0.36],
      [0.01, -0.36],
    ];
    to.facets(
      around.map((a, i) => line.map(([r, h], j) => ring(a, r * (j < 2 ? uneven(i) : 1), h))),
      (i, j) => [i * 1.9, j * 0.6],
      { lot: lot + 0.13, kind: KIND.coat, tone: (_, j) => (j > 1 ? 0.03 : 0.8) },
      false,
    );
    // Shutters lean over the rim, each of another width, and small parts sit between them.
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + x + 0.4 * Math.sin(i * 7 + y);
      const w = 0.3 + 0.16 * Math.sin(i * 3.1 + x);
      const petal: Place = (r, t, h) => ring(a + t / Math.max(r, 1), r, h);
      slab(to, petal, {
        rows: [
          [1.88, -w * 1.2, w * 1.4],
          [2.3, -w * 2, w * 2.1],
          [3.0, -w * 1.3, w * 2],
        ],
        ...{ lift: [0.34, -0.12], deep: 0.36, bevel: 0.035 },
        look: { lot: (lot + i * 0.17) % 1, kind: KIND.ceramic, tone: 0.95 },
      });
      for (let k = 0; k < 4; k++) {
        const b = a + 0.5 + k * 0.1;
        box(
          to,
          ring,
          [b, b + 0.055],
          [1.92, 2.2 + 0.1 * ((k * 3 + i) % 4)],
          [-0.4, -0.05 + 0.07 * ((k + i) % 3)],
          {
            ...{ lot: k * 0.2, kind: k % 2 ? KIND.works : KIND.titanium, tone: 0.8 },
          },
        );
      }
    }
  }
}

/** The weapons, each of which turns by itself. */
export interface Guns {
  geometry: BufferGeometry;
  many: number;
  /** `aim` holds weapon `i` at an angle of its own. */
  turn(mesh: InstancedMesh, t: number, aim?: (i: number) => number | undefined): void;
}
/** Where each weapon stands, in the ring's own frame: its foot, and what is out and ahead from it. */
export const gunStands = (): readonly Stand[] => nests().flatMap((n) => n.stands);
export function guns(): Guns {
  const places = gunStands();
  const { far, each, moves } = TUNING.turn;
  const [m, q, one] = [new Matrix4(), new Quaternion(), new Vector3(1, 1, 1)];
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const stands = places.map(({ at, out, ahead }) => {
    const z = ahead.clone().cross(out).normalize();
    return { at, q: new Quaternion().setFromRotationMatrix(m.makeBasis(ahead, out, z)) };
  });
  // Where weapon `i` looks in its `n`-th spell: the same each time the film runs.
  const aim = (i: number, n: number) => {
    const x = Math.abs(Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    return (x * 2 - 1) * far + i * 2.4;
  };
  return {
    geometry: gun(),
    many: places.length,
    turn(mesh, t, held) {
      stands.forEach((s, i) => {
        const x = t / each + i * 0.381;
        const n = Math.floor(x);
        const k = clamp((x - n) / moves);
        const a = held?.(i) ?? mix(aim(i, n - 1), aim(i, n), k * k * (3 - 2 * k));
        mesh.setMatrixAt(
          i,
          m.compose(s.at, q.copy(s.q).multiply(spin.setFromAxisAngle(up, a)), one),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** What all of it is made of. */
export const alloy = alienMetal;

export function ring(): Group {
  const ship = new Group();
  const rng = makeRng(derive(0, 'enemy-ring'));
  const to = new Skin();
  const lights: BufferGeometry[] = [];
  for (const side of [-1, 1]) arm(to, side, lights, rng);
  body(to, lights, rng);
  stem(to, lights, rng);
  eye(to, rng);
  for (const { plate, spots } of nests()) seat(to, plate, spots, rng.float());
  ship.add(new Mesh(to.done(), alloy()));
  const lamp = new MeshBasicMaterial();
  for (const g of lights) ship.add(new Mesh(g, lamp));
  return ship;
}
