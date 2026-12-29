import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';
import { lampLight, movingMember, readMoves, readPerson } from './bridge-crew';
import { type Bone, skinOf } from './people';
import { PROPOSED, piecePose, SHOT, smooth, WHEN } from './script';
import { wornMetal } from './worn';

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
  /** The tower under it, from the top down: how high, how much wider than the room, and how far back it reaches. */
  tower: [
    [-0.7, 0.9, 1],
    [-1.7, 0.8, 1],
    [-6.2, 0.98, 2.6],
    [-21, 1.42, 6.2],
  ] as const,
  /** Rows of windows in the tower's walls: how high, and how many of the places have one. */
  slits: { rows: [-3, -5.1, -8, -10.6], share: 0.42, wide: 0.62, high: 0.42 },
  rail: { high: 0.9, each: 1.6, thick: 0.045 },
  light: {
    wall: new Color(1.9, 1.32, 0.8),
    ceiling: new Color(4.2, 3.1, 2),
    screen: new Color(0.42, 1.1, 1.75),
    amber: new Color(1.7, 0.85, 0.28),
    slit: new Color(1.9, 1.3, 0.72),
  },
  /** The low command deck: a rounded front, glass that leans back under a brow of armour, and flanks that run down into the hull. */
  swept: {
    plan: [
      [-7.2, 5],
      [-6.8, -1.8],
      [-1.7, -7.4],
      [1.7, -7.4],
      [6.8, -1.8],
      [7.2, 5],
    ],
    leans: -0.7,
    head: 3.05,
    /** Rings of the brow and the roof: how high, how far out from the walls, and how much they rise toward the back. */
    roof: [
      [2.92, -0.62, 0],
      [2.9, 0.7, 0.05],
      [3.25, 0.8, 0.2],
      [3.85, -1.7, 0.75],
      [4.05, -3.4, 1.05],
    ],
    /** Rings of the ledge under the glass. */
    sill: [
      [0.8, -0.1, 0],
      [0.72, 0.5, 0],
      [0.1, 1.1, 0],
    ],
    /**
     * It sits in a wedge of armour that rises out of the hull ahead and runs into the ship's back behind. From the nose
     * on: how far along, then half the width and the height of its deck, of its shoulder, and of its foot.
     */
    wedge: [
      [-38, 0.8, -4.6, 3, -6, 8, -18],
      [-9, 4.6, 0, 9, -2.4, 15, -18],
      [-1.5, 8.4, 0.15, 11.8, -2.4, 17, -19],
      [5.5, 8.9, 0.15, 12.4, -2.4, 17.5, -20],
      [24, 7.5, -0.6, 11, -3.4, 16, -21],
      [52, 3, -6.5, 6, -8.5, 11, -22],
    ],
    rake: [0, 3, 13],
    /** How many of its plates have three windows, how large they are, and how far apart. */
    slits: { share: 0.2, wide: 0.55, high: 0.32, apart: 0.8 },
    /** Behind the room the roof runs down to a tail: how far back, how wide, how high, and where its foot is. */
    tail: [
      [5, 1, 4.9, 0],
      [16, 0.86, 3.4, -0.6],
      [44, 0.3, -4.6, -7],
    ],
    /** Armour plates on it: how large, how thick, and the gap between them. */
    plate: {
      ...{ size: 2.7, thick: 0.24, gap: 0.08, dark: 0.06 },
      tones: [0.8, 1.1],
      /** How many are thicker, how many carry boxes, and the slabs along the foot of the wedge. */
      ...{ bold: 0.22, boxes: 0.2 },
      slab: { each: 3.1, wide: 2.5, lean: 2.2, long: [0.42, 0.62], thick: [0.8, 1.25], gone: 0.12 },
    },
    /** A ridge along the middle of the roof: where it begins and ends, how high, and half its width. */
    ridge: { from: [-3.6, 4.2], to: [15, 5.6], foot: [4, 3.2], half: [0.3, 0.7] },
  },
  /** What the alarm leaves of all this light. */
  alarm: new Color(1.15, 0.16, 0.08),
  /** The officer bends over the desk, and looks up when they speak: how far, from when in the shot, in how long. */
  officer: { bent: 0.62, up: 0.2, nod: 0.5, speaks: 0.45, takes: 0.55 },
  /** The alarm lamp on the back wall: where, how large, its light, how often it blinks, and when it begins. */
  lamp: {
    at: new Vector3(-6.25, 2.7, 4.15),
    r: 0.13,
    light: new Color(9, 0.75, 0.2),
    often: 1.6,
    glows: 9,
  },
  /** The real people are drawn for so long after the shots that show them (s). */
  spare: 0.5,
} as const;

type Rng = ReturnType<typeof makeRng>;
const SWEPT = PROPOSED.swept;
const PLAN: readonly (readonly [number, number])[] = SWEPT ? TUNING.swept.plan : TUNING.plan;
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

type Quad = readonly [Vector3, Vector3, Vector3, Vector3];
/** Flat faces, each with its own normal. Corners go round against the clock, seen from outside. */
function faces(quads: readonly Quad[], tones?: readonly number[]): BufferGeometry {
  const [at, way, tint]: number[][] = [[], [], []];
  for (const [i, [a, b, c, d]] of quads.entries()) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const p of [a, b, c, a, c, d]) {
      at!.push(p.x, p.y, p.z);
      way!.push(n.x, n.y, n.z);
      if (tones) tint!.push(tones[i]!, tones[i]!, tones[i]!);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at!, 3));
  g.setAttribute('normal', new Float32BufferAttribute(way!, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Array((at!.length / 3) * 2).fill(0), 2));
  if (tones) g.setAttribute('color', new Float32BufferAttribute(tint!, 3));
  return g;
}

interface Tower {
  walls: BufferGeometry[];
  dark: BufferGeometry[];
  lit: BufferGeometry[];
}
/** The tower: closed walls with ribs, pipes and rows of windows that lie in frames. */
function tower(rng: Rng): Tower {
  const { slits } = TUNING;
  const { plan, tower: levels } = TUNING;
  const [walls, dark, lit]: [BufferGeometry[], BufferGeometry[], BufferGeometry[]] = [[], [], []];
  const corner = (i: number, level: number) => {
    const [[x, z], [y, wide, back]] = [plan[i]!, levels[level]!];
    return v(x * wide, y, z > 0 ? z * back : z * wide);
  };
  const quads: Quad[] = [];
  for (let i = 0; i + 1 < plan.length; i++)
    for (let j = 0; j + 1 < levels.length; j++) {
      const q: Quad = [corner(i, j + 1), corner(i, j), corner(i + 1, j), corner(i + 1, j + 1)];
      const out = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize();
      const isOut = out.dot(q[0].clone().add(q[2]).setY(0)) > 0;
      if (!isOut) out.negate();
      quads.push(isOut ? q : [q[3], q[2], q[1], q[0]]);
      const at = (k: number, h: number, far: number) =>
        q[1].clone().lerp(q[2], k).lerp(q[0].clone().lerp(q[3], k), h).addScaledVector(out, far);
      const long = q[0].distanceTo(q[3]);
      // Ribs from the foot to the top, a band where the wall bends, and pipes that run between them.
      const ribs = Math.max(1, Math.round(long / 3.4));
      for (let r = 0; r <= ribs; r++) {
        const k = 0.02 + (0.96 * r) / ribs;
        walls.push(beam(at(k, 0, 0.12), at(k, 1, 0.12), 0.34, 0.5));
        if (j > 0 && r < ribs && rng.float() < 0.5) {
          const p = k + (rng.range(0.25, 0.75) * 0.96) / ribs;
          const next = p + 0.25 / long;
          dark.push(beam(at(p, 0, 0.1), at(p, 1, 0.1), 0.13, 0.13));
          dark.push(beam(at(next, 0.1, 0.08), at(next, 0.8, 0.08), 0.08, 0.08));
        }
      }
      walls.push(beam(at(0, 1, 0.1), at(1, 1, 0.1), 0.55, 0.3));
      const [top, foot] = [q[1].y, q[0].y];
      for (const row of slits.rows) {
        if (row > top - 0.5 || row < foot + 0.5) continue;
        const h = (top - row) / (top - foot);
        for (let r = 0; r < ribs; r++) {
          if (rng.float() > slits.share) continue;
          const first = 0.02 + (0.96 * (r + 0.28)) / ribs;
          for (let w = 0; w < 3; w++) {
            const k = first + (w * (slits.wide + 0.16)) / long;
            const put = (wide: number, high: number, far: number) => {
              const [e, u] = [wide / long / 2, high / 2 / (top - foot)];
              const f: Quad = [
                at(k - e, h + u, far),
                at(k - e, h - u, far),
                at(k + e, h - u, far),
                at(k + e, h + u, far),
              ];
              return faces([isOut ? f : [f[3], f[2], f[1], f[0]]]);
            };
            dark.push(put(slits.wide + 0.13, slits.high + 0.13, 0.03));
            if (rng.float() < 0.8) lit.push(put(slits.wide, slits.high, 0.045));
          }
        }
      }
    }
  walls.push(faces(quads));
  return { walls, dark, lit };
}

/** A corner of the room's wall, moved outward by `far`. */
function moved(i: number, far: number): Vector3 {
  const way = (k: number) => {
    const [a, b] = [PLAN[k]!, PLAN[k + 1]!];
    return v(b[1] - a[1], 0, a[0] - b[0]).normalize();
  };
  const [one, two] = [way(Math.max(0, i - 1)), way(Math.min(PLAN.length - 2, i))];
  const out = one.clone().add(two).normalize();
  return v(PLAN[i]![0], 0, PLAN[i]![1]).addScaledVector(out, far / out.dot(one));
}
/** Armour on a face: rows of plates of many lengths, some thicker, with gaps between them and small boxes on a few. */
function plated([a, b, c, d]: Quad, rng: Rng, slabs?: 'up' | 'down'): BufferGeometry {
  const { size, thick, gap, tones, dark, bold, boxes, slab } = TUNING.swept.plate;
  const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  const [wide, high] = [(a.distanceTo(d) + b.distanceTo(c)) / 2, a.distanceTo(b)];
  const at = (x: number, y: number, far: number) =>
    a.clone().lerp(d, x).lerp(b.clone().lerp(c, x), y).addScaledVector(n, far);
  const [out, tint]: [Quad[], number[]] = [[], []];
  // A block on the face: its edges, how far it stands out, and how far its far end leans along.
  const block = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    far: number,
    tone: number,
    lean = 0,
  ) => {
    const ring = (h: number, inset: number) => {
      const [e, u] = [inset / wide, inset / high];
      return [
        at(x0 + e, y0 + u, h),
        at(x0 + e + lean, y1 - u, h),
        at(x1 - e + lean, y1 - u, h),
        at(x1 - e, y0 + u, h),
      ] as const;
    };
    const [low, top] = [ring(0, 0), ring(far, Math.min(0.12, far * 0.4))];
    out.push([...top]);
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4;
      out.push([low[k]!, low[m]!, top[m]!, top[k]!]);
    }
    tint.push(tone, tone, tone, tone, tone);
  };
  const [gx, gy] = [gap / wide, gap / high];
  const rows = Math.max(1, Math.round(high / size));
  for (let j = 0; j < rows; j++)
    for (let x = 0; x < 1; ) {
      const long = (size * rng.range(0.6, 2.4)) / wide;
      const end = x + long > 1 - (0.5 * size) / wide ? 1 : x + long;
      const far = thick * (rng.float() < bold ? rng.range(1.8, 3) : rng.range(0.5, 1.2));
      const tone = rng.float() < dark ? 0.35 : rng.range(...tones);
      const [y0, y1] = [j / rows, (j + 1) / rows];
      block(x + gx, end - gx, y0 + gy, y1 - gy, far, tone);
      if (rng.float() < boxes)
        for (let k = 0; k < 3; k++) {
          const [w, h] = [rng.range(0.4, 1.3) / wide, rng.range(0.3, 0.9) / high];
          const [p, q] = [rng.range(x + gx, end - gx - w), rng.range(y0 + gy, y1 - gy - h)];
          if (p > x && q > y0) block(p, p + w, q, q + h, far + rng.range(0.25, 0.8), tone * 0.85);
        }
      x = end;
    }
  // Long slabs lean against its foot, side by side, like those on the hull.
  if (slabs)
    for (let x = slab.each / 2; x < wide - slab.each; x += slab.each) {
      if (rng.float() < slab.gone) continue;
      const long = rng.range(...slab.long);
      const [y0, y1] = slabs === 'up' ? [0, long] : [1, 1 - long];
      const [low, top] = [Math.min(y0, y1), Math.max(y0, y1)];
      const [w, lean] = [slab.wide / wide, slab.lean / wide];
      const from = x / wide + (slabs === 'up' ? 0 : lean);
      block(
        from,
        from + w,
        low,
        top,
        rng.range(...slab.thick),
        rng.range(...tones),
        slabs === 'up' ? lean : -lean,
      );
    }
  return faces(out, tint);
}
/** The wedge under the low command deck, with its windows. */
function wedge(rng: Rng): Tower & { armour: BufferGeometry[] } {
  const { wedge: stations, slits, rake } = TUNING.swept;
  const [quads, armour]: [Quad[], BufferGeometry[]] = [[], []];
  const [dark, lit]: [BufferGeometry[], BufferGeometry[]] = [[], []];
  const section = ([z, ...p]: readonly number[]) =>
    [-3, -2, -1, 1, 2, 3].map((k) => {
      const i = (Math.abs(k) - 1) * 2;
      // Its nose slopes down to the hull.
      const ahead = z === stations[0]![0] ? rake[Math.abs(k) - 1]! : 0;
      return v(Math.sign(k) * p[i]!, p[i + 1]!, z! - ahead);
    });
  const face = (q: Quad, slabs?: 'up' | 'down') => {
    quads.push(q);
    armour.push(plated(q, rng, slabs));
    if (!slabs) return;
    const [a, b, c, d] = q;
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    const along = d.clone().sub(a).normalize();
    const up = b.clone().sub(a).addScaledVector(along, -b.clone().sub(a).dot(along)).normalize();
    const [nx, ny] = [Math.round(a.distanceTo(d) / 3.6), Math.round(a.distanceTo(b) / 3.6)];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const isUpper = slabs === 'up' ? j >= ny / 2 : j < ny / 2;
        if (!isUpper || rng.float() > slits.share * 2) continue;
        const mid = a
          .clone()
          .lerp(d, (i + 0.5) / nx)
          .lerp(b.clone().lerp(c, (i + 0.5) / nx), (j + 0.5) / ny);
        for (const w of [-1, 0, 1]) {
          const put = (wide: number, high: number, far: number) => {
            const at = (x: number, y: number) =>
              mid
                .clone()
                .addScaledVector(along, w * slits.apart + (x * wide) / 2)
                .addScaledVector(up, (y * high) / 2)
                .addScaledVector(n, far);
            return faces([[at(-1, -1), at(-1, 1), at(1, 1), at(1, -1)]]);
          };
          dark.push(put(slits.wide + 0.14, slits.high + 0.14, 0.78));
          if (rng.float() < 0.8) lit.push(put(slits.wide, slits.high, 0.8));
        }
      }
  };
  for (let j = 0; j + 1 < stations.length; j++) {
    const [near, far] = [section(stations[j]!), section(stations[j + 1]!)];
    for (let k = 0; k + 1 < near.length; k++)
      face(
        [far[k]!, far[k + 1]!, near[k + 1]!, near[k]!],
        k === 0 ? 'up' : k === 4 ? 'down' : undefined,
      );
  }
  const nose = section(stations[0]!);
  for (const [k, m] of [
    [0, 1],
    [1, 2],
  ] as const)
    face([nose[k]!, nose[m]!, nose[5 - m]!, nose[5 - k]!]);
  // Between the plates it is dark.
  return { walls: [], dark: [faces(quads), ...dark], lit, armour };
}
/** The low command deck: one band of glass round its front, under a brow of armour that runs back into a tail. */
function sweptShell(rng: Rng): {
  hull: BufferGeometry[];
  bars: BufferGeometry[];
  panes: BufferGeometry[];
  armour: BufferGeometry[];
} {
  const armour: BufferGeometry[] = [];
  const { sill, bars, bar } = TUNING;
  const { head, leans, roof, sill: ledge, tail, ridge } = TUNING.swept;
  const quads: Quad[] = [];
  const last = PLAN.length - 1;
  const ring = (i: number, [y, far, rises]: readonly [number, number, number]) => {
    const p = moved(i, far);
    return p.setY(y + (rises * (p.z + 7.1)) / 12.1);
  };
  const face = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, isPlated = true) => {
    const q: Quad = [d, c, b, a];
    quads.push(q);
    if (isPlated) armour.push(plated(q, rng));
  };
  for (let i = 0; i < last; i++) {
    for (const rings of [roof, ledge] as const)
      for (let j = 0; j + 1 < rings.length; j++) {
        const [low, high] =
          rings === roof ? [rings[j]!, rings[j + 1]!] : [rings[j + 1]!, rings[j]!];
        face(ring(i, high), ring(i, low), ring(i + 1, low), ring(i + 1, high), j > 0);
      }
    // The top closes toward the middle.
    const top = roof[roof.length - 1]!;
    const [a, b] = [ring(i, top), ring(i + 1, top)];
    face(a.clone().setX(0), a, b, b.clone().setX(0), false);
  }
  // The tail: a back that falls away behind the room.
  const section = ([z, wide, high, foot]: readonly [number, number, number, number]) =>
    [
      [-8.6, foot],
      [-7.8, foot + (high - foot) * 0.62],
      [-3.2, high],
      [3.2, high],
      [7.8, foot + (high - foot) * 0.62],
      [8.6, foot],
    ].map(([x, y]) => v(x! * wide, y!, z));
  for (let j = 0; j + 1 < tail.length; j++) {
    const [near, far] = [section(tail[j]!), section(tail[j + 1]!)];
    for (let k = 0; k + 1 < near.length; k++) face(far[k]!, near[k]!, near[k + 1]!, far[k + 1]!);
  }
  // Its front is closed beside the room.
  const front = section(tail[0]!);
  for (const [k, m] of [
    [0, 1],
    [1, 2],
  ] as const) {
    const q: Quad = [front[k]!, front[m]!, front[5 - m]!, front[5 - k]!];
    quads.push(q, [q[3], q[2], q[1], q[0]]);
  }
  // A ridge along the roof, like the back of a blade.
  const { from, to, foot, half } = ridge;
  const [nose, end] = [v(0, from[1], from[0]), v(0, to[1], to[0])];
  for (const s of [-1, 1]) {
    const [a, b] = [v(s * half[0], foot[0], from[0]), v(s * half[1], foot[1], to[0])];
    if (s < 0) face(b, end, nose, a);
    else face(a, nose, end, b);
  }
  const [frame, panes]: [BufferGeometry[], BufferGeometry[]] = [[], []];
  for (let i = 0; i < last; i++) {
    const [a, b] = [moved(i, 0).setY(sill), moved(i + 1, 0).setY(sill)];
    const [c, d] = [moved(i + 1, leans).setY(head), moved(i, leans).setY(head)];
    panes.push(faces([[c, b, a, d]]));
    const many = Math.max(1, Math.round(a.distanceTo(b) / (bars * 1.6)));
    for (let k = i === 0 ? 0 : 1; k <= many; k++) {
      const thick = k === many || k === 0 ? bar * 1.8 : bar * 0.8;
      const [foot, top] = [a.clone().lerp(b, k / many), d.clone().lerp(c, k / many)];
      frame.push(beam(foot, top, thick, thick * 1.6));
    }
    frame.push(beam(a, b, 0.14, 0.12));
  }
  return { hull: [faces(quads)], bars: frame, panes, armour };
}

/** A rail round the roof. */
function rails(): BufferGeometry[] {
  const { plan, roof, rail } = TUNING;
  const out: BufferGeometry[] = [];
  for (let i = 0; i + 1 < plan.length; i++) {
    const [[ax, az], [bx, bz]] = [plan[i]!, plan[i + 1]!];
    const [a, b] = [v(ax * 1.05, roof, az * 1.05), v(bx * 1.05, roof, bz * 1.05)];
    const many = Math.max(1, Math.round(a.distanceTo(b) / rail.each));
    for (let k = 0; k <= many; k++) {
      const p = a.clone().lerp(b, k / many);
      out.push(beam(p, p.clone().setY(roof + rail.high), rail.thick, rail.thick));
    }
    for (const h of [0.5, 1]) {
      const y = roof + rail.high * h;
      out.push(beam(a.clone().setY(y), b.clone().setY(y), rail.thick, rail.thick));
    }
  }
  return out;
}

/** Gives a glowing surface a pattern of its own, worked out from where a place is (`vAt`) and from its `uv` (`vOn`). */
function drawn(m: MeshBasicMaterial, key: string, code: string): MeshBasicMaterial {
  m.customProgramCacheKey = () => `bridge ${key}`;
  m.onBeforeCompile = (s) => {
    const own = '#include <common>\nvarying vec3 vAt; varying vec2 vOn;';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', own)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vOn = uv;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `${own} float one(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }`,
      )
      .replace('#include <color_fragment>', code);
  };
  return m;
}
/** The back wall: panels, brighter under each lamp and dim toward its corners. */
const WALL = `vec2 q = vAt.xy; float lit1 = 0.0;
  for (int i = -1; i <= 1; i++) { vec2 e = q - vec2(float(i) * 4.0, 3.5); lit1 += 0.75 / (1.0 + 1.1 * dot(e, e)); }
  vec2 cell = vec2(q.x / 1.1, q.y / 0.85), f = abs(fract(cell) - 0.5); float seam1 = smoothstep(0.5, 0.465, max(f.x, f.y));
  diffuseColor.rgb *= (0.10 + lit1) * (0.35 + 0.65 * seam1) * (0.75 + 0.4 * one(floor(cell))) * smoothstep(7.4, 4.2, abs(q.x));`;
/** A screen: lines of text, a curve and a few marks, all a little different from the next. */
const SCREEN = `float who = floor((vAt.x + 20.0) / 1.45), row = floor(vOn.y * 14.0);
  float text = step(0.25, fract(vOn.y * 14.0)) * step(fract(vOn.x * 2.0 + 0.04), 0.25 + 0.6 * one(vec2(row, who + floor(vOn.x * 2.0)))) * step(0.3, one(vec2(floor(vOn.x * 34.0), row + who)));
  float wave = 0.32 + 0.12 * sin(vOn.x * 9.0 + who) + 0.07 * sin(vOn.x * 31.0 + who * 2.0), curve = smoothstep(0.035, 0.0, abs(vOn.y - wave));
  float rim = step(0.03, min(min(vOn.x, 1.0 - vOn.x), min(vOn.y, 1.0 - vOn.y)));
  float shown = mix(curve + 0.35 * step(vOn.y, wave) + 0.12 * step(0.9, fract(vOn.x * 8.0)), text, one(vec2(who, 4.0)) < 0.3 ? 1.0 : step(0.52, vOn.y));
  diffuseColor.rgb *= rim * (0.13 + 1.15 * shown);`;

/** A flat sheet with the outline of the room, a little wider. */
function sheet(y: number, more: number, down: boolean): ShapeGeometry {
  const s = new Shape();
  PLAN.forEach(([x, z], i) => {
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
  /** Four real people who move as if the alarm had just gone off, and the lamp that blinks. */
  alarmed(
    moves: ArrayBuffer,
    person: (who: string) => { file: ArrayBuffer; points: number; triangles: number },
  ): void;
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
  const { light, roof } = TUNING;
  const add = (m: Material, ...g: BufferGeometry[]) => {
    const flat = g.map((one) => (one.index ? one.toNonIndexed() : one));
    const mesh = new Mesh(mergeGeometries(flat)!, m);
    mesh.castShadow = mesh.receiveShadow = !(m instanceof MeshBasicMaterial);
    group.add(mesh);
    return mesh;
  };
  const { hull, bars, panes, armour } = SWEPT ? sweptShell(rng) : { ...shell(rng), armour: [] };
  const low = SWEPT ? wedge(rng) : null;
  const under = low ?? tower(rng);
  const metal = wornMetal({ color: '#a9b1bc', metalness: 0.72, roughness: 0.3 }, 0.32);
  const floor = new BoxGeometry(13, 1.6, 10.5);
  add(metal, ...hull, ...under.walls, ...(SWEPT ? [] : [sheet(roof - 0.1, 1.05, false), floor]));
  if (SWEPT) {
    const own = { color: '#7b8390', metalness: 0.62, roughness: 0.48 };
    add(wornMetal(own, 0.4, undefined, true), ...armour, ...(low?.armour ?? []));
  }
  const pipes = wornMetal({ color: '#3a3e45', metalness: 0.5, roughness: 0.5 }, 0.6);
  add(pipes, ...under.dark, ...(SWEPT ? [] : rails()));
  add(lit(light.slit), ...under.lit);
  add(new MeshStandardMaterial({ color: '#23262c', roughness: 0.5, metalness: 0.7 }), ...bars);
  const dark = new MeshStandardMaterial({ color: '#15171c', roughness: 0.6, metalness: 0.3 });

  // The room. Its walls hold the light that the lamps in it would give, softest at the floor.
  const [, back] = PLAN[0]!;
  const wall = new BoxGeometry(13.6, 3.4, 0.2, 24, 8, 1).translate(0, 1.7, back - 0.3);
  add(drawn(lit(light.wall), 'wall', WALL), wall);
  add(dark, sheet(0.82, 0.96, false), sheet(SWEPT ? 3.2 : 3.6, SWEPT ? 0.93 : 0.99, true));
  const desks: BoxGeometry[] = [];
  const screens: BoxGeometry[] = [];
  const keys: BoxGeometry[] = [];
  const ambers: BoxGeometry[] = [];
  for (let x = -6; x < 6; x += 1.45) {
    const wide = rng.range(0.8, 1.25);
    const panel = new BoxGeometry(wide, rng.range(0.5, 1.1), 0.08);
    panel.translate(x + 0.5, rng.range(1.7, 2.3), back - 0.46);
    screens.push(panel);
    // Posts that part the wall.
    desks.push(new BoxGeometry(0.16, 3.4, 0.3).translate(x - 0.25, 1.7, back - 0.5));
  }
  desks.push(new BoxGeometry(13.6, 1.25, 0.9).translate(0, 0.62, back - 0.9));
  // The far side is a dark wall with two screens.
  desks.push(new BoxGeometry(0.2, 3.1, 7.2).translate(6.6, 2.1, 1.2));
  for (const z of [-0.6, 2.6]) {
    const panel = new BoxGeometry(1.7, 1, 0.08).rotateY(-Math.PI / 2);
    screens.push(panel.translate(6.44, 2.35, z));
  }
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
    (rng.float() < 0.6 ? keys : ambers).push(g);
  }
  add(dark, ...desks);
  add(drawn(lit(light.screen), 'screen', SCREEN), ...screens);
  add(lit(light.screen), ...keys);
  add(lit(light.amber), ...ambers);
  add(
    lit(light.ceiling),
    ...[-4, 0, 4].map((x) => new BoxGeometry(0.22, 0.05, 7).translate(x, SWEPT ? 3.12 : 3.52, 0.4)),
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

  /** The alarm lamp's light now. It is black until somebody puts the lamp there. */
  const lamp = { value: new Color(0, 0, 0) };
  const bulb = new MeshBasicMaterial({ color: 0 });
  const moving: { mesh: Mesh; moment: { value: number } }[] = [];
  let moves: ReturnType<typeof readMoves> | undefined;

  /** Desks, floor and wall take the lamp's light too. */
  const lightUp = () => {
    dark.customProgramCacheKey = () => 'bridge dark lamp';
    dark.onBeforeCompile = (s) => {
      s.uniforms.uLamp = lamp;
      const own = '#include <common>\nvarying vec3 vRoom; varying vec3 vWay;';
      s.vertexShader = s.vertexShader
        .replace('#include <common>', own)
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvRoom = position; vWay = normal;',
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `${own}\n${lampLight(TUNING.lamp.at)}`)
        .replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += diffuseColor.rgb * lampLight(vRoom, vWay);',
        );
    };
    dark.needsUpdate = true;
  };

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
    alarmed(file, person) {
      moves = readMoves(file);
      captain.whole.removeFromParent();
      officer.whole.removeFromParent();
      const { at, r } = TUNING.lamp;
      for (const one of moves.people) {
        const { file: own, points, triangles: many } = person(one.who);
        const m = movingMember(readPerson(own, points, many), one, lamp, {
          ...{ tall: TUNING.tall, floor: 0.82, lampAt: at },
        });
        group.add(m.mesh);
        moving.push(m);
      }
      const body = new Mesh(new BoxGeometry(r * 3.4, r * 2.6, r).translate(0, 0, r), dark);
      const light = new Mesh(new SphereGeometry(r, 16, 12), bulb);
      for (const o of [body, light]) {
        o.position.copy(at);
        group.add(o);
      }
      lightUp();
    },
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
      if (moves) {
        // It is quick to light up and slow to fade, like a lamp with a filament.
        const k = ((t - SHOT.s5a) * TUNING.lamp.often) % 1;
        const on = smooth(0, 0.12, k) * (1 - smooth(0.2, 0.75, k));
        bulb.color.copy(TUNING.lamp.light).multiplyScalar(0.05 + on);
        lamp.value.copy(TUNING.lamp.light).multiplyScalar(on * (TUNING.lamp.glows / 9));
        const s = (t - SHOT.s5a - moves.from) * moves.fps;
        for (const [i, m] of moving.entries()) {
          const last = moves.people[i]!.poses - 2;
          m.moment.value = Math.min(last, Math.max(0, s));
          m.mesh.visible = t > SHOT.s5a + moves.from && t < SHOT.s6a + TUNING.spare;
        }
      }
      officer.upper.rotation.x = bent + (up - bent) * k;
      officer.head.rotation.x = nod - (nod + 0.12) * k;
      officer.head.rotation.y = -0.35 * k;
      // The captain breathes, and turns their head a little toward the voice.
      captain.upper.rotation.x = 0.012 * Math.sin(t * 1.7);
      captain.head.rotation.y = -0.45 * smooth(from + takes, from + takes * 2.4, t);
    },
  };
}
