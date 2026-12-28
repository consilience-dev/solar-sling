import {
  BoxGeometry,
  Color,
  type CylinderGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';
import { plating } from '../study/hull';
import { type Bone, skinOf } from './people';
import { piecePose, SHOT, smooth, WHEN } from './script';

/**
 * The bridge on top of the ship's tower: a room behind tall windows, with the captain and an officer in it.
 * It is built in metres. Ahead is -z, and the floor is at 0.
 */
const TUNING = {
  /** Where its floor is on the ship, and how much of the scene's unit a metre is. */
  at: new Vector3(-0.5, 3.06, 6.05),
  scale: 0.1,
  /** The corners of its walls, from the back on the left round the front: across and along. */
  plan: [
    [-7, 5],
    [-7, -2.6],
    [-3.8, -6],
    [3.8, -6],
    [7, -2.6],
    [7, 5],
  ] as const,
  /** Heights: the foot of the glass, its top, and the top of the roof. The glass leans out by so much. */
  sill: 0.75,
  head: 3.25,
  roof: 4.15,
  leans: 0.45,
  /** How far apart the bars in the glass stand, and how thick they are. */
  bars: 2.3,
  bar: 0.1,
  /** The two in it are drawn a little larger than they are, so that they read from outside. */
  tall: 1.18,
  light: {
    wall: new Color(1.05, 0.72, 0.42),
    ceiling: new Color(4.2, 3.1, 2),
    screen: new Color(0.35, 0.95, 1.5),
    amber: new Color(1.7, 0.85, 0.28),
  },
  /** What the alarm leaves of all this light. */
  alarm: new Color(1.15, 0.16, 0.08),
  /** The officer bends over the desk, and looks up when they speak: how far, from when in the shot, in how long. */
  officer: { bent: 0.62, up: 0.2, nod: 0.5, speaks: 0.45, takes: 0.55 },
} as const;

type Rng = ReturnType<typeof makeRng>;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const CLOTH = [0.008, 0.01, 0.014] as const;
const SKIN = [0.07, 0.042, 0.03] as const;
const HAIR = [0.01, 0.009, 0.008] as const;

/** The captain stands with both hands behind their back. The officer holds on to the desk. Hips at 0, front +z. */
function body(isCaptain: boolean): { trunk: Bone[]; head: Bone[]; legs: Bone[] } {
  const [trunk, head, legs]: [Bone[], Bone[], Bone[]] = [[], [], []];
  const bone = (
    to: Bone[],
    a: Vector3,
    b: Vector3,
    ra: number,
    rb: number,
    tone: Bone['tone'] = CLOTH,
  ) => to.push({ a, b, ra, rb, tone });
  for (const s of [-1, 1]) {
    bone(trunk, v(s * 0.06, 0, 0), v(s * 0.05, 0.16, 0), 0.115, 0.1);
    bone(trunk, v(s * 0.05, 0.16, 0), v(s * 0.095, 0.38, 0), 0.1, 0.115);
    bone(trunk, v(s * 0.05, 0.45, 0), v(s * 0.185, 0.42, 0), 0.07, 0.07);
    const elbow = isCaptain ? v(s * 0.3, 0.16, -0.07) : v(s * 0.27, 0.2, 0.17);
    const wrist = isCaptain ? v(s * 0.08, 0.0, -0.17) : v(s * 0.24, 0.02, 0.4);
    bone(trunk, v(s * 0.2, 0.42, 0), elbow, 0.062, 0.05);
    bone(trunk, elbow, wrist, 0.05, 0.036);
    bone(trunk, wrist, wrist.clone().add(v(-s * 0.03, -0.03, 0.05)), 0.036, 0.028, SKIN);
    bone(legs, v(s * 0.09, 0, 0), v(s * 0.12, -0.45, 0.01), 0.1, 0.066);
    bone(legs, v(s * 0.12, -0.45, 0.01), v(s * 0.13, -0.88, 0), 0.062, 0.05);
  }
  bone(head, v(0, -0.06, -0.01), v(0, 0.06, 0.01), 0.056, 0.05, SKIN);
  bone(head, v(0, 0.11, 0.045), v(0, 0.2, 0.01), 0.052, 0.084, SKIN);
  bone(head, v(0, 0.225, -0.012), v(0, 0.15, -0.03), 0.09, 0.08, HAIR);
  // The officer wears their hair up.
  if (!isCaptain) bone(head, v(0, 0.24, -0.1), v(0, 0.25, -0.13), 0.045, 0.045, HAIR);
  return { trunk, head, legs };
}

interface Person {
  whole: Group;
  /** Turns at the hips. */
  upper: Group;
  /** Turns at the neck. */
  head: Group;
}
function person(isCaptain: boolean, cloth: Material): Person {
  const parts = body(isCaptain);
  const [whole, upper, head] = [new Group(), new Group(), new Group()];
  head.position.set(0, 0.52, 0);
  head.add(new Mesh(skinOf(parts.head), cloth));
  upper.add(new Mesh(skinOf(parts.trunk), cloth), head);
  upper.position.y = 0.94;
  const legs = new Mesh(skinOf(parts.legs), cloth);
  legs.position.y = 0.94;
  whole.add(upper, legs);
  return { whole, upper, head };
}

/** A bar from one place to another, `wide` across and `high` up. */
function beam(a: Vector3, b: Vector3, wide: number, high: number): BoxGeometry {
  const g = new BoxGeometry(wide, high, a.distanceTo(b));
  const m = new Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0));
  return g.applyMatrix4(m.setPosition(a.clone().lerp(b, 0.5)));
}

/** Its walls, bars and roof, and what stands on the roof. */
function shell(rng: Rng): { hull: BoxGeometry[]; bars: BoxGeometry[]; panes: BoxGeometry[] } {
  const { plan, sill, head, roof, leans, bars, bar } = TUNING;
  const [hull, frame, panes]: [BoxGeometry[], BoxGeometry[], BoxGeometry[]] = [[], [], []];
  for (let i = 0; i + 1 < plan.length; i++) {
    const [[ax, az], [bx, bz]] = [plan[i]!, plan[i + 1]!];
    const long = Math.hypot(bx - ax, bz - az);
    // Outward of this wall.
    const out = v((bz - az) / long, 0, -(bx - ax) / long);
    if (out.dot(v((ax + bx) / 2, 0, (az + bz) / 2)) < 0) out.negate();
    const at = (k: number, y: number, far = 0) =>
      v(ax + (bx - ax) * k, y, az + (bz - az) * k).addScaledVector(out, far);
    hull.push(beam(at(-0.02, sill / 2 - 0.1), at(1.02, sill / 2 - 0.1), 0.5, sill + 0.2));
    hull.push(beam(at(-0.03, sill - 0.05, 0.18), at(1.03, sill - 0.05, 0.18), 0.5, 0.16));
    const high = roof - head;
    hull.push(
      beam(at(-0.04, head + high / 2, 0.42), at(1.04, head + high / 2, 0.42), 0.7, high * 0.9),
    );
    hull.push(beam(at(-0.06, head + 0.05, 0.75), at(1.06, head + 0.05, 0.75), 0.5, 0.18));
    const many = Math.max(1, Math.round(long / bars));
    for (let k = 0; k <= many; k++) {
      const thick = k === 0 || k === many ? bar * 2.4 : bar;
      frame.push(beam(at(k / many, sill), at(k / many, head, leans), thick, thick * 1.8));
    }
    for (const y of [0, 1])
      frame.push(
        beam(
          at(0, sill + y * (head - sill), y * leans),
          at(1, sill + y * (head - sill), y * leans),
          0.16,
          0.12,
        ),
      );
    // The glass itself, a little inside the bars.
    const g = new BoxGeometry(long, Math.hypot(head - sill, leans), 0.02);
    const m = new Matrix4().makeBasis(
      v((bx - ax) / long, 0, (bz - az) / long),
      v(0, head - sill, 0)
        .addScaledVector(out, leans)
        .normalize(),
      out.clone(),
    );
    panes.push(g.applyMatrix4(m.setPosition(at(0.5, (sill + head) / 2, leans / 2 - 0.05))));
  }
  for (let i = 0; i < 26; i++) {
    const [w, h, d] = [rng.range(0.5, 2.4), rng.range(0.2, 0.8), rng.range(0.5, 2.6)];
    const g = new BoxGeometry(w, h, d);
    hull.push(g.translate(rng.range(-5, 5), roof + h / 2 - 0.15, rng.range(-3.4, 4.4)));
  }
  return { hull, bars: frame, panes };
}

/** A flat sheet with the outline of the room, a little wider. */
function sheet(y: number, more: number, down: boolean): ShapeGeometry {
  const s = new Shape();
  TUNING.plan.forEach(([x, z], i) => {
    if (i === 0) s.moveTo(x * more, z * more);
    else s.lineTo(x * more, z * more);
  });
  s.closePath();
  const g = new ShapeGeometry(s);
  // The sheet lies in x and y, and its y becomes z.
  g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
  if (!down) g.scale(1, 1, -1);
  const index = g.index!;
  if (!down)
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
  return g.translate(0, y, 0);
}

export interface Bridge {
  group: Group;
  triangles: number;
  update(t: number): void;
}
export function bridge(): Bridge {
  const rng = makeRng(derive(0, 'attack-bridge'));
  const group = new Group();
  const lamps: { m: MeshBasicMaterial; own: Color }[] = [];
  const lit = (own: Color) => {
    const m = new MeshBasicMaterial({ color: own });
    lamps.push({ m, own });
    return m;
  };
  const { light, roof, plan } = TUNING;
  const add = (m: Material, ...g: (BoxGeometry | ShapeGeometry | CylinderGeometry)[]) => {
    const mesh = new Mesh(mergeGeometries(g.map((one) => one.toNonIndexed()))!, m);
    mesh.castShadow = mesh.receiveShadow = !(m instanceof MeshBasicMaterial);
    group.add(mesh);
    return mesh;
  };
  const { hull, bars, panes } = shell(rng);
  const plate = { color: '#9aa3af', cell: 6, wear: 0.35, rough: 0.5, metal: 0.45 };
  add(plating(plate), ...hull, sheet(roof - 0.1, 1.05, false), new BoxGeometry(13, 1.6, 10.5));
  add(new MeshStandardMaterial({ color: '#23262c', roughness: 0.5, metalness: 0.7 }), ...bars);
  const dark = new MeshStandardMaterial({ color: '#15171c', roughness: 0.6, metalness: 0.3 });

  // The room. Its walls hold the light that the lamps in it would give, softest at the floor.
  const [, back] = plan[0]!;
  const wall = new BoxGeometry(13.6, 3.4, 0.2, 24, 8, 1).translate(0, 1.7, back - 0.3);
  add(lit(light.wall), wall);
  add(dark, sheet(0.82, 0.96, false), sheet(3.6, 0.99, true));
  const desks: BoxGeometry[] = [];
  const screens: BoxGeometry[] = [];
  const ambers: BoxGeometry[] = [];
  for (let x = -6; x < 6; x += 1.45) {
    const wide = rng.range(0.8, 1.25);
    const panel = new BoxGeometry(wide, rng.range(0.5, 1.1), 0.08);
    panel.translate(x + 0.5, rng.range(1.7, 2.3), back - 0.46);
    (rng.float() < 0.7 ? screens : ambers).push(panel);
    // Posts that part the wall.
    desks.push(new BoxGeometry(0.16, 3.4, 0.3).translate(x - 0.25, 1.7, back - 0.5));
  }
  desks.push(new BoxGeometry(13.6, 1.25, 0.9).translate(0, 0.62, back - 0.9));
  // The desk the officer leans on, and rows of others.
  desks.push(new BoxGeometry(3.2, 1.72, 0.8).translate(-0.6, 0.86, -3.3));
  desks.push(new BoxGeometry(0.9, 1.65, 3.2).translate(-5.75, 0.82, 2.5));
  for (let i = 0; i < 34; i++) {
    const g = new BoxGeometry(rng.range(0.08, 0.34), 0.03, rng.range(0.05, 0.16));
    const isFront = i < 18;
    g.translate(
      isFront ? -0.6 + rng.range(-1.5, 1.5) : -5.75 + rng.range(-0.4, 0.4),
      isFront ? 1.74 : 1.67,
      isFront ? -3.3 + rng.range(-0.3, 0.3) : 2.5 + rng.range(-1.5, 1.5),
    );
    (rng.float() < 0.6 ? screens : ambers).push(g);
  }
  add(dark, ...desks);
  add(lit(light.screen), ...screens);
  add(lit(light.amber), ...ambers);
  add(
    lit(light.ceiling),
    ...[-4, 0, 4].map((x) => new BoxGeometry(0.22, 0.05, 7).translate(x, 3.52, 0.4)),
  );
  const glass = new MeshStandardMaterial({
    ...{ color: '#0c1418', roughness: 0.06, metalness: 0 },
    ...{ transparent: true, opacity: 0.08, depthWrite: false },
  });
  const pane = add(glass, ...panes);
  pane.castShadow = false;
  pane.renderOrder = 6;

  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  // The floor of the room lies as high as the sill hides, so that they are seen from the knees up.
  const captain = person(true, cloth);
  captain.whole.position.set(-4.4, 0.82, -0.6);
  captain.whole.rotation.y = -1.9;
  const officer = person(false, cloth);
  officer.whole.position.set(-4.95, 0.82, 2.4);
  officer.whole.rotation.y = -Math.PI / 2 - 0.35;
  for (const { whole } of [captain, officer]) whole.scale.setScalar(TUNING.tall);
  group.add(captain.whole, officer.whole);

  let triangles = 0;
  group.traverse((o) => {
    const g = (o as Mesh).geometry;
    if (g) triangles += (g.index ?? g.getAttribute('position')).count / 3;
    o.frustumCulled = false;
  });
  const stand = new Matrix4().makeScale(TUNING.scale, TUNING.scale, TUNING.scale);
  stand.setPosition(TUNING.at);
  group.matrixAutoUpdate = false;
  const hue = new Color();
  const white = new Color(1, 1, 1);
  return {
    ...{ group, triangles },
    update(t) {
      // The last blast leaves nothing of it.
      group.visible = t < WHEN.blast;
      if (!group.visible) return;
      piecePose(1, t, group.matrix).multiply(stand);
      group.matrixWorldNeedsUpdate = true;
      hue.copy(white).lerp(TUNING.alarm, smooth(WHEN.alarm, WHEN.alarm + 0.4, t));
      for (const { m, own } of lamps) m.color.copy(own).multiply(hue);
      const { bent, up, nod, speaks, takes } = TUNING.officer;
      const from = SHOT.s5a + speaks;
      const k = smooth(from, from + takes, t);
      officer.upper.rotation.x = bent + (up - bent) * k;
      officer.head.rotation.x = nod - (nod + 0.12) * k;
      officer.head.rotation.y = -0.35 * k;
      // The captain breathes, and turns their head a little toward the voice.
      captain.upper.rotation.x = 0.012 * Math.sin(t * 1.7);
      captain.head.rotation.y = -0.45 * smooth(from + takes, from + takes * 2.4, t);
    },
  };
}
