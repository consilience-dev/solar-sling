import {
  BufferGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { derive, makeRng } from '@/core/prng';
import { cutPoint, cutTime, piecePose, TAKES, WHEN } from './script';

/** The crew, adrift after the ship is cut open. Each is a smooth body in one of a few limp poses, some in a suit. */

const TUNING = {
  /** Metres between the samples that a body's skin is laid through. */
  cell: 0.034,
  /** How softly limbs flow into the body, in metres. */
  blend: 0.035,
  /** How deep the creases of cloth look. */
  crease: 0.4,
  /** The scene's units in a metre. */
  scale: 0.1,
  uniforms: 6,
  suits: 2,
  /** One is hurt: the cut across the chest, how wide it is, and how far its blood has soaked the cloth, in metres. */
  cutFrom: [-0.1, 0.33, 0.12],
  cutTo: [0.03, 0.17, 0.12],
  cutWide: 0.014,
  soaked: 0.045,
  /** Drops round them: how many, how large in metres, and how far they have spread. */
  drops: 34,
  drop: [0.008, 0.032],
  apart: 0.5,
  /** How many leave through the cut, how many as the ship breaks, and how many are near at the end. */
  cut: 26,
  broken: 14,
  left: 13,
  near: 9,
};

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
type Tone = readonly [number, number, number];
const CLOTH: Tone = [0.06, 0.092, 0.155];
const DARK: Tone = [0.03, 0.032, 0.04];
const TRIM: Tone = [0.62, 0.17, 0.04];
const SKIN: readonly Tone[] = [
  [0.5, 0.29, 0.2],
  [0.3, 0.15, 0.09],
  [0.13, 0.06, 0.035],
];
const HAIR: readonly Tone[] = [
  [0.018, 0.011, 0.008],
  [0.09, 0.045, 0.018],
  [0.25, 0.17, 0.08],
];
const WHITE: Tone = [0.55, 0.55, 0.53];
const VISOR: Tone = [0.02, 0.022, 0.03];
const BLOOD: Tone = [0.26, 0.008, 0.008];
const FLESH: Tone = [0.5, 0.03, 0.02];

/** A limb: thick at one end and thinner at the other. */
export interface Bone {
  a: Vector3;
  b: Vector3;
  ra: number;
  rb: number;
  tone: Tone;
}
/** How far a place is outside a limb. */
export function outside({ a, b, ra, rb }: Bone, x: number, y: number, z: number): number {
  const [bx, by, bz] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const [px, py, pz] = [x - a.x, y - a.y, z - a.z];
  const k = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9);
  const h = Math.min(1, Math.max(0, k));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}

/** A body at rest without weight: knees and elbows half bent, each a little differently. Its front is +z. */
export function pose(rng: Rng, isSuit: boolean): Bone[] {
  const bones: Bone[] = [];
  const fat = isSuit ? 0.045 : 0;
  const bone = (a: Vector3, b: Vector3, ra: number, rb: number, tone: Tone) =>
    bones.push({ a, b, ra: ra + fat, rb: rb + fat, tone });
  const dir = (fore: number, out: number, side: number) =>
    v(side * Math.sin(out), -Math.cos(out) * Math.cos(fore), Math.cos(out) * Math.sin(fore));
  const [cloth, boot, trim] = isSuit ? [WHITE, WHITE, TRIM] : [CLOTH, DARK, TRIM];
  const skin = isSuit ? TRIM : SKIN[Math.floor(rng.float() * SKIN.length)]!;
  const hair = HAIR[Math.floor(rng.float() * HAIR.length)]!;
  const lean = rng.range(-0.05, 0.12);
  const at = (x: number, y: number, z = 0) => v(x, y, z + lean * y * y * 2);
  for (const s of [-1, 1]) {
    bone(at(s * 0.055, 0.0), at(s * 0.05, 0.14), 0.1, 0.088, cloth);
    bone(at(s * 0.05, 0.14), at(s * 0.085, 0.37), 0.088, 0.1, cloth);
    bone(at(s * 0.05, 0.43), at(s * 0.17, 0.42), 0.062, 0.062, cloth);
    bone(at(s * 0.02, 0.47), at(s * 0.06, 0.45), 0.056, 0.05, trim);
    const out = rng.range(0.25, 1.35);
    const fore = rng.range(0.1, 1.3);
    const elbow = at(s * 0.185, 0.415).addScaledVector(dir(fore, out, s), 0.29);
    bone(at(s * 0.185, 0.415), elbow, 0.053, 0.043, cloth);
    const wrist = elbow
      .clone()
      .addScaledVector(dir(fore + rng.range(0.3, 1.2), out * 0.6, s), 0.25);
    bone(elbow, wrist, 0.043, 0.032, cloth);
    const palm = dir(fore + rng.range(0.2, 0.9), out * 0.4, s);
    bone(wrist, wrist.clone().addScaledVector(palm, 0.13), 0.028, 0.02, skin);
    const thigh = rng.range(0.05, 1.0);
    const splay = rng.range(0.03, 0.25);
    const bend = thigh - rng.range(0.25, 1.4);
    const knee = at(s * 0.09, -0.03).addScaledVector(dir(thigh, splay, s), 0.43);
    bone(at(s * 0.09, -0.03), knee, 0.088, 0.06, cloth);
    const calf = knee.clone().addScaledVector(dir(bend, splay * 0.6, s), 0.2);
    const ankle = knee.clone().addScaledVector(dir(bend, splay * 0.6, s), 0.41);
    bone(knee, calf, 0.06, 0.058, cloth);
    bone(calf, ankle, 0.06, 0.047, boot);
    const toe = ankle.clone().addScaledVector(dir(bend + 0.95, splay, s), 0.17);
    bone(ankle, toe, 0.045, 0.034, boot);
  }
  const nod = v(rng.range(-0.05, 0.05), 0, rng.range(-0.05, 0.08));
  if (isSuit) {
    bone(at(0, 0.6).add(nod), at(0, 0.64).add(nod), 0.115, 0.115, WHITE);
    bone(at(0, 0.61, 0.055).add(nod), at(0, 0.65, 0.055).add(nod), 0.088, 0.088, VISOR);
    for (const s of [-1, 1])
      bone(at(s * 0.09, 0.08, -0.19), at(s * 0.09, 0.4, -0.19), 0.05, 0.05, WHITE);
    return bones;
  }
  bone(at(0, 0.42), at(0, 0.54).addScaledVector(nod, 0.5), 0.05, 0.046, skin);
  const chin = at(0, 0.585, 0.03).add(nod);
  const crown = at(0, 0.68, 0.0).addScaledVector(nod, 1.4);
  bone(chin, crown, 0.055, 0.088, skin);
  bone(
    crown.clone().add(v(0, 0.015, -0.018)),
    crown.clone().add(v(0, -0.04, -0.03)),
    0.094,
    0.085,
    hair,
  );
  // Long hair floats up from the head.
  if (rng.float() < 0.5) {
    const tail = crown.clone().add(v(0, 0.03, -0.09));
    const mid = tail.clone().add(v(rng.range(-0.06, 0.06), 0.09, -0.08));
    bone(tail, mid, 0.036, 0.034, hair);
    bone(mid, mid.clone().add(v(rng.range(-0.08, 0.08), 0.12, 0.0)), 0.034, 0.012, hair);
  }
  return bones;
}

/** Lays a skin round the limbs. */
export function skinOf(bones: readonly Bone[]): BufferGeometry {
  const { cell, blend } = TUNING;
  const far = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (const b of bones) {
      const e = outside(b, x, y, z);
      const h = Math.max(0, blend - Math.abs(d - e)) / blend;
      d = Math.min(d, e) - h * h * blend * 0.25;
    }
    return d;
  };
  const [lo, hi] = [v(1e9, 1e9, 1e9), v(-1e9, -1e9, -1e9)];
  for (const { a, b, ra, rb } of bones)
    for (const [p, r] of [
      [a, ra],
      [b, rb],
    ] as const) {
      lo.min(p.clone().addScalar(-r - 2 * cell));
      hi.max(p.clone().addScalar(r + 2 * cell));
    }
  const size = hi.clone().sub(lo).divideScalar(cell).ceil();
  const [nx, ny, nz] = [size.x + 1, size.y + 1, size.z + 1];
  const field = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        field[id(i, j, k)] = far(lo.x + i * cell, lo.y + j * cell, lo.z + k * cell);
  // One corner in each cell that the skin passes, in the middle of where it crosses the cell's edges.
  const own = new Int32Array(field.length).fill(-1);
  const [p, n, c]: number[][] = [[], [], []];
  const bit = (e: number, axis: number) => (e >> axis) & 1;
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const at = (e: number) => field[id(i + bit(e, 0), j + bit(e, 1), k + bit(e, 2))]!;
        const sum = [0, 0, 0];
        let many = 0;
        for (let e = 0; e < 8; e++)
          for (let axis = 0; axis < 3; axis++) {
            if (bit(e, axis)) continue;
            const [s, t] = [at(e), at(e | (1 << axis))];
            if (s < 0 === t < 0) continue;
            for (let x = 0; x < 3; x++) sum[x]! += bit(e, x) + (x === axis ? s / (s - t) : 0);
            many++;
          }
        if (many === 0) continue;
        own[id(i, j, k)] = p!.length / 3;
        const x = lo.x + (i + sum[0]! / many) * cell;
        const y = lo.y + (j + sum[1]! / many) * cell;
        const z = lo.z + (k + sum[2]! / many) * cell;
        p!.push(x, y, z);
        const h = cell * 0.5;
        const g = v(
          far(x + h, y, z) - far(x - h, y, z),
          far(x, y + h, z) - far(x, y - h, z),
          far(x, y, z + h) - far(x, y, z - h),
        ).normalize();
        let [near, tone] = [1e9, bones[0]!.tone];
        for (const b of bones) {
          const d = outside(b, x, y, z);
          if (d < near) [near, tone] = [d, b.tone];
        }
        // Cloth lies in creases.
        const isCloth = tone === CLOTH || tone === WHITE;
        const fold = isCloth ? TUNING.crease : 0;
        const run = Math.sin(y * 71 + Math.sin(x * 43 + z * 29) * 2.1);
        g.add(v(0, fold * run, 0.4 * fold * Math.sin(x * 57 + y * 31))).normalize();
        n!.push(g.x, g.y, g.z);
        const worn = 1 + 0.22 * fold * run;
        c!.push(tone[0] * worn, tone[1] * worn, tone[2] * worn);
      }
  const index: number[] = [];
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const inside = field[id(i, j, k)]! < 0;
        for (let axis = 0; axis < 3; axis++) {
          const step = [0, 0, 0];
          step[axis] = 1;
          if (inside === field[id(i + step[0]!, j + step[1]!, k + step[2]!)]! < 0) continue;
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
          const cellAt = (du: number, dw: number) => {
            const q = [i, j, k];
            q[u]! -= du;
            q[w]! -= dw;
            return own[id(q[0]!, q[1]!, q[2]!)]!;
          };
          const [a, b, d, e] = [cellAt(1, 1), cellAt(0, 1), cellAt(0, 0), cellAt(1, 0)];
          if (inside) index.push(a, b, d, a, d, e);
          else index.push(a, d, b, a, e, d);
        }
      }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p!, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n!, 3));
  g.setAttribute('color', new Float32BufferAttribute(c!, 3));
  g.setIndex(index);
  return g;
}

/** Someone adrift: from where and when, how fast, and how they turn. */
export interface Drifter {
  at: Vector3;
  from: number;
  until: number;
  go: Vector3;
  way: Quaternion;
  axis: Vector3;
  spin: number;
  body: number;
  /** The one who is hurt. */
  isHurt: boolean;
  /** Stands where it is told, whatever the ship did. */
  isPlaced: boolean;
}
/** When those near the camera are where the picture wants them. */
const PASS = WHEN.sweepEnd + 5.7;
/** The body with the wound comes after all the others. */
const HURT = TUNING.uniforms + TUNING.suits;
export function drifters(): Drifter[] {
  const rng = makeRng(derive(0, 'attack-people'));
  const list: Drifter[] = [];
  const add = (
    at: Vector3,
    from: number,
    until: number,
    go: Vector3,
    spin: number,
    isPlaced = false,
    isHurt = false,
  ) =>
    list.push({
      ...{ at, from, until, go, spin: spin * rng.range(0.4, 1) * (rng.float() < 0.5 ? -1 : 1) },
      way: new Quaternion().setFromEuler(
        new Euler(rng.range(0, 6.3), rng.range(0, 6.3), rng.range(0, 6.3)),
      ),
      axis: v(rng.normal(), rng.normal(), rng.normal()).normalize(),
      ...{ isPlaced, isHurt },
      body: isHurt ? HURT : list.length % HURT,
    });
  const jitter = (k: number) => v(rng.normal() * k, rng.normal() * k, rng.normal() * k);
  // Out of the cut with the last of the air.
  for (let i = 0; i < TUNING.cut; i++) {
    const u = rng.range(0.05, 0.98);
    const isFar = i % 3 !== 0;
    const at = isFar ? v(-1.7, 0.45, cutPoint(u).z - 2.2) : cutPoint(u);
    const go = isFar
      ? v(-rng.range(0.25, 1.05), rng.range(0.02, 0.32), rng.range(-0.22, 0.12))
      : v(rng.range(-0.3, 0.3), rng.range(0.3, 0.9), rng.range(-0.2, 0.2));
    add(at.add(jitter(0.12)), cutTime(u) + rng.range(0.3, 3.4), WHEN.blast, go, 1.1);
  }
  for (let i = 0; i < TUNING.broken; i++) {
    const isAft = i % 2 === 0;
    const at = v(rng.range(-1.1, 1.1), rng.range(-0.6, 0.7), isAft ? 7.4 : -5.6);
    const go = v(rng.normal() * 0.35, rng.normal() * 0.35, rng.normal() * 0.12);
    const from = (isAft ? WHEN.breakAft : WHEN.breakFore) + rng.range(0.6, 2.4);
    add(at, from, WHEN.blast, go, 0.8);
  }
  /** A place in the picture of a take: how deep, how far to the right and up as shares of the depth. */
  const seen = (take: string, u: number, deep: number, right: number, high: number) => {
    const { a, b } = TAKES.find((k) => k.name === take)!;
    const eye = a[0].clone().lerp(b[0], u);
    const way = a[1].clone().lerp(b[1], u).sub(eye).normalize();
    const side = way
      .clone()
      .cross(v(0, 1, 0))
      .normalize();
    const up = side.clone().cross(way);
    return eye
      .addScaledVector(way, deep)
      .addScaledVector(side, deep * right)
      .addScaledVector(up, deep * high);
  };
  // Those who come past the camera while it looks into the cut.
  for (let i = 0; i < TUNING.near; i++) {
    const at = seen(
      'The crew',
      0.5,
      1.7 + 5 * (i / TUNING.near),
      rng.range(-0.5, 0.5),
      rng.range(-0.18, 0.3),
    );
    const go = v(-rng.range(0.12, 0.3), rng.range(0.05, 0.16), -rng.range(0.02, 0.16));
    const from = WHEN.sweepEnd + 0.6 + rng.float();
    add(at.addScaledVector(go, from - PASS), from, WHEN.blast, go, 0.7, true);
  }
  // One of them is hurt, and turns slowly, facing us, in a cloud of their own blood.
  {
    const at = seen('The crew', 0.5, 1.25, -0.3, 0.06);
    const go = v(-0.05, 0.03, 0.045);
    const from = WHEN.sweepEnd + 0.6;
    add(at.clone().addScaledVector(go, from - PASS), from, WHEN.blast, go, 0.1, true, true);
    const one = list[list.length - 1]!;
    const eye = seen('The crew', 0.5, 0, 0, 0);
    one.way
      .setFromRotationMatrix(new Matrix4().lookAt(eye, at, v(0.5, 0.8, 0.2).normalize()))
      .multiply(new Quaternion().setFromEuler(new Euler(-0.5, 0.45, 1.15)));
    one.axis.copy(v(0.3, 1, 0.2).normalize());
  }
  // Those among the wreckage at the end, long after they left the ship.
  for (let i = 0; i < TUNING.left; i++) {
    const at = seen(
      'What is left',
      i / TUNING.left,
      rng.range(1.9, 6),
      rng.range(-0.55, 0.55),
      rng.range(-0.28, 0.27),
    );
    add(at, WHEN.blast + 4, WHEN.end + 1, jitter(0.035), 0.32, true);
  }
  return list;
}

/** Lays a wound across the chest of a body: open flesh, and the blood that has soaked in round it. */
export function wounded(g: BufferGeometry): BufferGeometry {
  const { cutFrom, cutTo, cutWide, soaked } = TUNING;
  const line: Bone = {
    ...{ a: v(cutFrom[0]!, cutFrom[1]!, cutFrom[2]!), b: v(cutTo[0]!, cutTo[1]!, cutTo[2]!) },
    ...{ ra: 0, rb: 0, tone: BLOOD },
  };
  const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (z < 0) continue;
    const ragged = 1 + 0.35 * Math.sin(x * 61 + y * 47);
    const d = outside(line, x, y, line.a.z);
    if (d < cutWide * ragged) c.setXYZ(i, ...FLESH);
    else if (d < soaked * ragged) c.setXYZ(i, ...BLOOD);
  }
  return g;
}

export interface People {
  group: Group;
  triangles: number;
  update(t: number): void;
}
export function people(): People {
  const rng = makeRng(derive(0, 'attack-bodies'));
  const all = drifters();
  const group = new Group();
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
  let triangles = 0;
  const kinds = Array.from({ length: HURT + 1 }, (_, i) => {
    const skin = skinOf(pose(rng, i >= TUNING.uniforms && i < HURT));
    const body = i === HURT ? wounded(skin) : skin;
    const own = all.filter((d) => d.body === i);
    const mesh = new InstancedMesh(body, cloth, own.length);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    triangles += (body.index!.count / 3) * own.length;
    return { mesh, own };
  });
  // Drops of blood are round without weight. They hang about the one who lost them, and slowly part.
  const hurt = all.find((d) => d.isHurt)!;
  const red = new MeshStandardMaterial({ roughness: 0.12, metalness: 0 });
  red.color.setRGB(...BLOOD);
  const blood = new InstancedMesh(new SphereGeometry(1, 10, 8), red, TUNING.drops);
  blood.frustumCulled = false;
  group.add(blood);
  const drops = Array.from({ length: TUNING.drops }, () => {
    const [least, most] = TUNING.drop as [number, number];
    const far = rng.float() ** 1.5;
    return {
      at: v(rng.normal(), rng.normal() * 0.7, rng.normal() + 0.6).multiplyScalar(far),
      size: least + (most - least) * rng.float() ** 3,
      seed: rng.range(0, 6),
    };
  });
  const [m, ship, q, p] = [new Matrix4(), new Matrix4(), new Quaternion(), new Vector3()];
  const size = v(TUNING.scale, TUNING.scale, TUNING.scale);
  const chest = new Vector3();
  return {
    ...{ group, triangles },
    update(t) {
      for (const { mesh, own } of kinds) {
        let n = 0;
        for (const d of own) {
          if (t < d.from || t > d.until) continue;
          const s = t - d.from;
          // They leave from where the ship's middle is then, and go straight on.
          p.copy(d.at);
          if (!d.isPlaced) p.applyMatrix4(piecePose(1, d.from, ship));
          p.addScaledVector(d.go, s);
          q.setFromAxisAngle(d.axis, d.spin * s).multiply(d.way);
          mesh.setMatrixAt(n++, m.compose(p, q, size));
        }
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
      blood.visible = t >= hurt.from && t <= hurt.until;
      if (!blood.visible) return;
      const age = t - hurt.from;
      q.setFromAxisAngle(hurt.axis, hurt.spin * age).multiply(hurt.way);
      drops.forEach((d, i) => {
        // They wobble as they go.
        const wide = 1 + 0.16 * Math.sin(age * 5 + d.seed);
        const far = TUNING.apart * TUNING.scale * (0.6 + age * 0.09);
        p.copy(hurt.at)
          .addScaledVector(hurt.go, age)
          .addScaledVector(chest.set(0, 0.24, 0.16).applyQuaternion(q), TUNING.scale)
          .addScaledVector(chest.copy(d.at).applyQuaternion(q), far);
        const r = d.size * TUNING.scale;
        blood.setMatrixAt(i, m.compose(p, q, chest.set(r * wide, r / wide, r)));
      });
      blood.instanceMatrix.needsUpdate = true;
    },
  };
}
