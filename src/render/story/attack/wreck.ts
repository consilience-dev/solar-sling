import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { warship } from '../study/warship';
import { COLD, MOLTEN } from './melt';
import { inWindow62, SHOT, WINDOW_62 } from './script';
import { cutUp, type Finer, lot as lotOf, type Welded, weld } from './weld';
import { guts } from './wound';

/**
 * What he sees from his window, as a mix: a few large pieces that one knows for parts of the ship, some of middle size,
 * and few small ones, with space between them. Each is cut out of the real ship, with its own plates, paint, guns and
 * floors, and torn where it broke.
 */
type Three = readonly [number, number, number];
interface Section {
  /** The box of the ship it is cut from. */
  low: Three;
  high: Three;
  /** Which ends are torn: -1 the front, 1 the back, 0 both. */
  torn: -1 | 0 | 1;
  /** Where it is in his window at its start and end: across and up, -1 to 1, and how far away. */
  from: Three;
  to: Three;
  /** Which way its open end looks, to the right, up and to us, so that the sun shines into it, and how it lies then. */
  faces: Three;
  roll: number;
  spin: number;
  /** How hot it still is deep inside. */
  hot: number;
  /** It broke off along its side, as a fin does, not across. */
  root?: boolean;
}
const TUNING = {
  sections: [
    // The middle of the ship: three floors with rooms, the thick hull round them, and its blue roof.
    {
      low: [-2.4, -2, -3.2],
      high: [2.45, 3, 2.6],
      ...{ torn: 0, from: [0.74, -0.2, 27], to: [0.6, -0.38, 25] },
      ...{ faces: [-0.45, 0.3, 0.84], roll: 0.35, spin: 0.05, hot: 0.36 },
    },
    // The right hull with two of its guns.
    {
      low: [2.45, -2, 3.4],
      high: [5.9, 2, 11.2],
      ...{ torn: 0, from: [0.5, 0.82, 44], to: [0.42, 0.7, 42] },
      ...{ faces: [0.35, 0.3, 0.88], roll: 2.6, spin: 0.07, hot: 0 },
    },
    // The end of the left hull with its engines.
    {
      low: [-6.2, -2, 11.8],
      high: [-2.4, 2, 19],
      ...{ torn: -1, from: [1.0, 0.62, 36], to: [0.92, 0.72, 35] },
      ...{ faces: [-0.6, 0.35, 0.7], roll: 0.9, spin: 0.09, hot: 0.3 },
    },
    // The great cooling fin, broken off at its root, with the pipes that ran through it.
    {
      low: [5.3, -3, -0.4],
      high: [11.4, 3, 17.8],
      ...{ torn: -1, from: [-0.5, 0.42, 50], to: [-0.62, 0.62, 48] },
      ...{ faces: [0.55, 0.62, 0.56], roll: 0.4, spin: 0.12, hot: 0, root: true },
    },
  ] as readonly Section[],
  /** Small ones: which part of the ship, and where they go, as above. */
  small: [
    { low: [-2.3, 0.4, 3], high: [0.2, 2.4, 5.2] },
    { low: [2.5, -1, -3], high: [4.6, 1.4, -0.6] },
    { low: [0, -1.8, -9], high: [2.2, 0.2, -6.8] },
  ] as readonly { low: Three; high: Three }[],
  crumbs: {
    many: 12,
    far: [30, 58],
    wide: 1.1,
    high: 0.8,
    drift: 0.08,
    scale: [0.35, 1],
    hot: 0,
  },
  /** The first second and a half are short: the middle of the ring stays free of small ones. */
  free: 0.62,
  /** How far the torn end wanders, how much further the frame and floors reach out than the plates, and how many plates are gone near it. */
  tear: { wander: 0.55, frame: 0.75, gone: 0.6, near: 1.3 },
  /** How far in from the end metal is bent, and how much; what is long is cut into edges of this length there. */
  bend: { deep: 1.5, much: 0.2, floors: 0.3, edge: 0.45 },
  /** The whole piece is a little wrung. */
  wrung: 0.035,
  /** The fin: its middle, how it slopes, and how thick it is; how its root is torn, bent open and burnt. */
  fin: {
    at: [5.5, -0.4],
    slope: -0.155,
    half: 0.2,
    wander: 0.8,
    open: 0.75,
    deep: 2.2,
    sag: 0.3,
    edge: 0.34,
    burnt: 5.5,
    black: [2.6, 0.75],
    /** Plates near the root that are gone: how large they are, how many, and how far in. */
    plate: [1.15, 0.85],
    gone: 0.65,
    near: 2.3,
    /** Beams across and pipes along: how many, how far they stick out and reach in, and how thick they are. */
    ribs: 11,
    out: 0.95,
    long: 4.4,
    rib: 0.075,
    pipe: 0.045,
    loose: 0.3,
    /** Its outline: where its front and back edges start at the root, and how they sweep. */
    starts: [2.6, 11.6],
    sweeps: [2.35, 1.14],
  },
  charred: [0.82, 0.5],
  /** How black the fire left the rest of the hull, in patches. */
  scorched: 0.85,
  /** The planet fills the sky below: its light on them. */
  planet: { from: [0.284, -0.853, 0.474], color: [0.35, 0.52, 0.8] },
} as const;

type Rng = ReturnType<typeof makeRng>;
const BONES = 'bones of the fin';
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const rgb = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
const wave = (x: number, y: number, z: number) =>
  (Math.sin(x * 2.1 + y * 1.3) +
    Math.sin(y * 2.7 - z * 1.9 + 1) +
    Math.sin(x * 4.3 - y * 3.7 + 2)) /
  3;

/** What was inside the fin: beams from its root outward, bent where they broke, and pipes along it between them. */
function bones(): Mesh {
  const rng = makeRng(derive(0, 'attack-fin-bones'));
  const { at, slope, half, ribs, out, long, rib, pipe, loose: bent, starts, sweeps } = TUNING.fin;
  /** They end inside its outline. */
  const holds = (x: number, z: number) =>
    z > starts[0] + sweeps[0] * (x - at[0]) && z < starts[1] + sweeps[1] * Math.max(0, x - at[0]);
  const f = new Faces(false);
  const mid = (x: number) => at[1] + slope * (x - at[0]);
  const run = (z: number, y: number, r: number, from: number, tone: number) => {
    const step = 0.3;
    const [dy, dz] = [rng.normal() * bent, rng.normal() * bent];
    const place = (x: number) => {
      const loose = Math.max(0, at[0] + 0.6 - x);
      return v(x, mid(x) + y + dy * loose * loose * 0.5, z + dz * loose * loose * 0.5);
    };
    for (let x = from; x < at[0] + long && holds(x + step, z); x += step)
      strut(place(x), place(x + step * 1.05), r, f, tone);
  };
  for (let i = 0; i < ribs; i++) {
    const z = 2.6 + (i / (ribs - 1)) * 9.6;
    if (!holds(at[0] + 1.5, z)) continue;
    const from = at[0] - out * rng.range(-0.3, 1);
    for (const s of [-1, 1]) run(z, s * half * 0.72, rib, from + rng.range(0, 0.4), 0.8);
    for (let x = from + 0.4; x < at[0] + long && holds(x + 0.5, z); x += 0.55)
      strut(
        v(x, mid(x) - half * 0.7, z),
        v(x + 0.5, mid(x + 0.5) + half * 0.7, z),
        rib * 0.5,
        f,
        0.7,
      );
    for (let k = 0; k < 2; k++)
      run(z + rng.range(0.2, 0.8), 0, pipe, at[0] - out * rng.range(-0.4, 1.3), 1.1);
  }
  for (let x = at[0] + 0.5; x < at[0] + long; x += 0.9)
    for (let z = starts[0]; z < 17; z += 0.6)
      if (holds(x, z) && holds(x, z + 0.6))
        strut(v(x, mid(x), z), v(x, mid(x), z + 0.62), pipe, f, 1);
  const m = plating({ color: '#6a6660', cell: 0.35, wear: 0.8, metal: 0.6 });
  m.vertexColors = true;
  m.name = BONES;
  return new Mesh(f.done(), m);
}

/** Metal near a torn end is cut finer, so that it can bend. */
const finer: Finer = ([x, y, z], reach) => {
  const { deep, edge } = TUNING.bend;
  const near = TUNING.sections.some(
    ({ low, high, torn }) =>
      x > low[0] &&
      x < high[0] &&
      y > low[1] &&
      ((torn < 1 && Math.abs(z - low[2]) < deep + reach) ||
        (torn > -1 && Math.abs(z - high[2]) < deep + reach)),
  );
  return near ? edge : null;
};

/** Cuts a part out of the ship. Its middle becomes the origin. */
export function cutOut(
  ship: readonly Welded[],
  low: Three,
  high: Three,
  torn: -1 | 0 | 1,
  rng: Rng,
): BufferGeometry {
  const { tear, bend, wrung } = TUNING;
  const mid = v(...low)
    .add(v(...high))
    .multiplyScalar(0.5);
  const [p, c, skin, deep, soot]: number[][] = [[], [], [], [], []];
  const seed = rng.float() * 9;
  /** How far inside the torn end a place is. */
  const inside = (x: number, y: number, z: number) => {
    const front = z - low[2] - tear.wander * wave(x + seed, y, 0);
    const back = high[2] - z - tear.wander * wave(x, y + seed, 3);
    return torn < 0 ? front : torn > 0 ? back : Math.min(front, back);
  };
  const [turnX, turnY, turnZ] = [rng.normal(), rng.normal(), rng.normal()].map((k) => k * wrung);
  const axis = (low[0] + high[0]) / 2;
  const half = [(high[0] - low[0]) / 2, (high[1] - low[1]) / 2] as const;
  for (const { geometry, material, isLight } of ship) {
    if (isLight || material.name === BONES) continue;
    const [at, tone, bit] = ['position', 'color', 'aBit'].map((k) => geometry.getAttribute(k)!);
    const paint = (material as MeshStandardMaterial).color;
    for (let i = 0; i < at!.count; i += 3) {
      const [x, y, z, w] = [bit!.getX(i), bit!.getY(i), bit!.getZ(i), bit!.getW(i)];
      if (x < low[0] || x > high[0] || y < low[1] || y > high[1]) continue;
      if (z < low[2] - 1.5 || z > high[2] + 1.5) continue;
      const isFrame = w > 1.5;
      const lot = w % 1;
      const off = Math.hypot((x - axis) / half[0], y / half[1]);
      // Floors, rooms and frame lie deeper than the plates, and reach out further where it broke.
      const isIn = isFrame || off < 0.62;
      const from = inside(x, y, z) + (isIn ? tear.frame * (0.4 + lot) : -0.5 * lot);
      if (from < 0 || (!isIn && from < tear.near && lot < tear.gone * (1 - from / tear.near)))
        continue;
      for (let k = i; k < i + 3; k++) {
        const [px, py, pz] = [at!.getX(k), at!.getY(k), at!.getZ(k)];
        const d = Math.max(0, inside(px, py, pz));
        // Near the end the metal is bent, each strip its own way, and more the further out it is.
        const b = bend.much * (isIn ? bend.floors : 1) * Math.max(0, 1 - d / bend.deep) ** 2;
        const [sx, sy] = [px - axis, py];
        const out = Math.hypot(sx, sy) || 1;
        const curl = b * (wave(px * 0.9, py * 0.9, seed) * 1.6 + (isIn ? 0 : 0.8));
        const q = v(
          px + (sx / out) * curl + b * 0.5 * wave(py * 1.7, pz, px),
          py + (sy / out) * curl + b * 0.6 * wave(pz * 1.3, px, py),
          pz + b * 0.4 * wave(px, pz * 2, py),
        ).sub(mid);
        const turn = turnZ! * q.z;
        q.set(
          q.x * Math.cos(turn) - q.y * Math.sin(turn) + turnX! * q.z * q.z * 0.3,
          q.x * Math.sin(turn) + q.y * Math.cos(turn) + turnY! * q.z * q.z * 0.3,
          q.z,
        );
        p!.push(q.x, q.y, q.z);
        c!.push(paint.r * tone!.getX(k), paint.g * tone!.getY(k), paint.b * tone!.getZ(k));
        skin!.push(isIn ? 0 : 1);
        deep!.push(
          isIn
            ? Math.min(1, Math.max(0, (d - 0.9) / 1.6)) *
                Math.min(1, Math.max(0, 1.4 * (0.9 - off)))
            : 0,
        );
        soot!.push(Math.max(0, 1 - d / 2.4));
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p!, 3));
  g.setAttribute('color', new Float32BufferAttribute(c!, 3));
  g.setAttribute('aSkin', new Float32BufferAttribute(skin!, 1));
  g.setAttribute('aDeep', new Float32BufferAttribute(deep!, 1));
  g.setAttribute('aSoot', new Float32BufferAttribute(soot!, 1));
  g.computeVertexNormals();
  return g;
}

/** Cuts out the fin: torn off along its root, the plates there bent open, and some gone so that one sees the pipes. */
export function finOut(ship: readonly Welded[], low: Three, high: Three): BufferGeometry {
  const { at, slope, half, wander, open, deep, sag, edge, burnt, black, plate, gone, near } =
    TUNING.fin;
  const middle = v(...low)
    .add(v(...high))
    .multiplyScalar(0.5);
  const [p, c, skin, soot]: number[][] = [[], [], [], []];
  const inside = (x: number, z: number) =>
    x - at[0] - wander * (0.7 * Math.sin(z * 0.55 + 1) + 0.45 * wave(z * 0.9, x * 0.6, z));
  for (const { geometry, material, isLight } of ship) {
    if (isLight) continue;
    const isBone = material.name === BONES;
    const [place, tone] = ['position', 'color'].map((k) => geometry.getAttribute(k)!);
    const paint = (material as MeshStandardMaterial).color;
    const pile: number[] = [];
    for (let i = 0; i < place!.count; i += 3) {
      const t = [i, i + 1, i + 2].flatMap((k) => [place!.getX(k), place!.getY(k), place!.getZ(k)]);
      const [x, y, z] = [0, 1, 2].map((k) => (t[k]! + t[k + 3]! + t[k + 6]!) / 3) as [
        number,
        number,
        number,
      ];
      if (!isBone && (x < low[0] || x > high[0])) continue;
      if (z < low[2] || z > high[2]) continue;
      const over = y - at[1] - slope * (x - at[0]);
      // Only the fin itself and what sits on it: the hull next to it stays behind.
      if (!isBone && Math.abs(over) > half + 0.25) continue;
      pile.length = 0;
      const isNear = !isBone && inside(x, z) < near + 1.5;
      pile.push(...(isNear ? cutUp(t, edge) : t));
      for (let j = 0; j < pile.length; j += 9) {
        const [cx, cz] = [0, 2].map(
          (k) => (pile[j + k]! + pile[j + 3 + k]! + pile[j + 6 + k]!) / 3,
        );
        const d = inside(cx!, cz!);
        if (!isBone) {
          if (d < 0) continue;
          // Whole plates are gone, on one side or the other.
          const row = Math.floor(cx! / plate[0]);
          const lost = lotOf(row, over > 0 ? 1 : 2, Math.floor(cz! / plate[1] + 0.5 * (row % 2)));
          if (lost < gone * (1 - d / near)) continue;
        }
        for (let k = j; k < j + 9; k += 3) {
          const [px, py, pz] = [pile[k]!, pile[k + 1]!, pile[k + 2]!];
          const far = Math.max(0, inside(px, pz));
          const b = Math.max(0, 1 - far / deep) ** 2;
          // Both sides bend open, each stretch as far as it was pulled, and the whole edge is dragged one way.
          const side = Math.sign(over);
          const pull = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(pz * 1.1 + side * 1.7));
          const up = isBone ? 0 : side * open * b * pull;
          p!.push(px + (isBone ? 0 : 0.35 * b * pull), py + up - sag * b, pz);
          const clean = 1 - black[1] * Math.max(0, 1 - far / black[0]);
          c!.push(
            clean * paint.r * tone!.getX(i),
            clean * paint.g * tone!.getY(i),
            clean * paint.b * tone!.getZ(i),
          );
          skin!.push(isBone ? 0 : 1);
          soot!.push(Math.max(0, 1 - far / burnt));
        }
      }
    }
  }
  for (let i = 0; i < p!.length; i += 3)
    [middle.x, middle.y, middle.z].forEach((m, k) => {
      p![i + k]! -= m;
    });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p!, 3));
  g.setAttribute('color', new Float32BufferAttribute(c!, 3));
  g.setAttribute('aSkin', new Float32BufferAttribute(skin!, 1));
  g.setAttribute('aDeep', new Float32BufferAttribute(new Float32Array(skin!.length), 1));
  g.setAttribute('aSoot', new Float32BufferAttribute(soot!, 1));
  g.computeVertexNormals();
  return g;
}

/** Burnt black round the torn ends, with a little heat left deep inside. */
function burnt(heat: number): MeshStandardMaterial {
  const m = plating({
    color: '#ffffff',
    cell: 0.9,
    fine: 0.6,
    wear: 0.9,
    metal: 0.45,
    rough: 0.55,
  });
  m.vertexColors = true;
  m.side = 2;
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key} part ${heat}`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    Object.assign(s.uniforms, { uCold: COLD });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aSkin, aDeep, aSoot; varying vec3 vBurnt;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvBurnt = vec3(aSkin, aDeep, aSoot);',
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBurnt;\n${MOLTEN}`)
      .replace(
        '#include <opaque_fragment>',
        `{ // The planet below is as wide as the sky: its light comes round the edges.
        vec3 faces = inverseTransformDirection(normal, viewMatrix);
        outgoingLight += diffuseColor.rgb * ${rgb(TUNING.planet.color)} * pow(0.5 + 0.5 * dot(faces, ${rgb(TUNING.planet.from)}), 2.0);
        float soot = max(smoothstep(0.2, 0.7, vBurnt.z + 0.9 * (pf(vShip * 1.1 + 2.0) - 0.5)), ${TUNING.scorched.toFixed(2)} * smoothstep(0.42, 0.62, pf(vShip * 0.55 + 5.0)));
        outgoingLight *= 1.0 - mix(${TUNING.charred[1].toFixed(2)}, ${TUNING.charred[0].toFixed(2)}, vBurnt.x) * soot;
        // The torn ends are cold and dark by now. A dull red is left only deep between the floors.
        // It fades evenly with the depth, without a pattern.
        float hot = ${heat.toFixed(2)} * vBurnt.y * mix(0.55, 1.0, pn3(vShip * 0.6 + 3.0));
        outgoingLight = tempered(min(outgoingLight, vec3(1.2)), hot) + molten(hot, abs(dot(normal, normalize(vViewPosition)))); }
        // A face without an area has no normal. One such pixel would shine like a lamp.
        outgoingLight = all(greaterThanEqual(outgoingLight, vec3(0.0))) ? min(outgoingLight, vec3(2.0)) : vec3(0.0);
        #include <opaque_fragment>`,
      );
  };
  return m;
}

interface Piece {
  mesh: Mesh;
  start: Vector3;
  go: Vector3;
  axis: Vector3;
  pose: Quaternion;
  spin: number;
}
export interface Wreck {
  group: Group;
  update(t: number): void;
}
/** Turns a piece so that its open end looks where it is asked to in his window. */
function posed([right, up, near]: Three, end: Vector3, roll: number): Quaternion {
  const mid = WINDOW_62[1] / 2;
  const at = (p: Three) => inWindow62(mid, p);
  const o = at([0, 0, 10]);
  const way = (p: Three) => at(p).sub(o).normalize();
  const faces = v(0, 0, 0)
    .addScaledVector(way([1, 0, 10]), right)
    .addScaledVector(way([0, 1, 10]), up)
    .addScaledVector(way([0, 0, 11]), -near)
    .normalize();
  return new Quaternion()
    .setFromUnitVectors(end, faces)
    .multiply(new Quaternion().setFromAxisAngle(end, roll));
}
/** They fly straight on, always as fast, and turn slowly. */
export function wreck(): Wreck {
  const rng = makeRng(derive(0, 'attack-mixed-wreck'));
  const group = new Group();
  const depthOnly = new MeshBasicMaterial({
    ...{ colorWrite: false, side: DoubleSide },
    ...{ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 },
  });
  const [first, last] = WINDOW_62;
  const whole = warship('home');
  whole.add(guts(true), bones());
  const ship = weld(whole, true, finer);
  const add = (
    mesh: Mesh,
    from: Vector3,
    to: Vector3,
    rest: Omit<Piece, 'mesh' | 'start' | 'go'>,
  ) => {
    mesh.castShadow = mesh.receiveShadow = true;
    // Its depth is drawn first, so that no metal behind other metal is painted.
    const before = new Mesh(mesh.geometry, depthOnly);
    before.renderOrder = -1;
    mesh.add(before);
    group.add(mesh);
    return { mesh, start: from, go: to.sub(from).divideScalar(last - first), ...rest };
  };
  const all: Piece[] = TUNING.sections.map((s) => {
    const cut = s.root ? finOut(ship, s.low, s.high) : cutOut(ship, s.low, s.high, s.torn, rng);
    const mesh = new Mesh(cut, burnt(s.hot));
    const pose = posed(s.faces, v(0, 0, s.torn > 0 ? 1 : -1), s.roll);
    // It turns slowly, so that one goes on looking into it.
    const axis = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    return add(mesh, inWindow62(first, s.from), inWindow62(last, s.to), {
      axis,
      pose,
      spin: s.spin,
    });
  });
  const { crumbs, free } = TUNING;
  const kinds = TUNING.small.map(({ low, high }) => cutOut(ship, low, high, 0, rng));
  const cold = burnt(crumbs.hot);
  for (let i = 0; i < crumbs.many; i++) {
    const mesh = new Mesh(kinds[i % kinds.length]!, cold);
    mesh.scale.setScalar(rng.range(...crumbs.scale));
    let place = [0, 0];
    while (Math.hypot(place[0]!, place[1]!) < free)
      place = [rng.range(-crumbs.wide, crumbs.wide), rng.range(-crumbs.high, crumbs.high)];
    const [x, y] = place as [number, number];
    const far = rng.range(...crumbs.far);
    const on = [x, y].map((k) => k + rng.normal() * crumbs.drift) as [number, number];
    const way = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    const pose = new Quaternion().setFromAxisAngle(way, rng.float() * Math.PI * 2);
    const axis = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    all.push(
      add(mesh, inWindow62(first, [x, y, far]), inWindow62(last, [...on, far * 0.96]), {
        ...{ axis, pose },
        spin: rng.range(0.15, 0.6),
      }),
    );
  }
  const turn = new Quaternion();
  return {
    group,
    update(t) {
      group.visible = t >= SHOT.s62 && t < SHOT.s64;
      if (!group.visible) return;
      const s = t - SHOT.s62;
      for (const { mesh, start, go, axis, pose, spin } of all) {
        mesh.position.copy(start).addScaledVector(go, s - first);
        mesh.quaternion.copy(pose).premultiply(turn.setFromAxisAngle(axis, spin * s));
      }
    },
  };
}
