import {
  type BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { marksTexture } from './marks';
import { MOLTEN } from './melt';
import { inWindow62, SHOT, WINDOW_62 } from './script';

/**
 * What he sees from his window, as a mix: a few large pieces that one knows for parts of the ship, some chunks of middle
 * size at different distances, and space between them. Each is solid: hull on one side, and torn decks on the others.
 */
const TUNING = {
  /** Where each is in his window at its start and its end: across and up, -1 to 1, and how far away. Then its size, how
   * many decks it has, and how fast it turns. */
  seen: [
    {
      from: [0.72, -0.12, 44],
      to: [0.6, -0.3, 40],
      size: 4.6,
      decks: 6,
      spin: 0.09,
      shape: [1, 1],
    },
    {
      from: [0.3, -0.52, 33],
      to: [0.12, -0.62, 31],
      size: 1.35,
      decks: 4,
      spin: 0.24,
      shape: [1.5, 0.7],
    },
    {
      from: [-0.3, 0.42, 60],
      to: [-0.42, 0.62, 57],
      size: 1.9,
      decks: 3,
      spin: 0.18,
      shape: [0.7, 1.2],
    },
    {
      from: [0.42, 0.62, 70],
      to: [0.34, 0.5, 64],
      size: 2.1,
      decks: 5,
      spin: 0.14,
      shape: [1.6, 0.9],
    },
    {
      from: [0.92, 0.55, 38],
      to: [0.86, 0.66, 35],
      size: 1.5,
      decks: 4,
      spin: 0.2,
      shape: [1, 0.6],
    },
    {
      from: [0.02, -0.16, 78],
      to: [0.16, -0.12, 72],
      size: 1.6,
      decks: 3,
      spin: 0.3,
      shape: [1.3, 1],
    },
    {
      from: [0.55, -0.72, 26],
      to: [0.42, -0.98, 23],
      size: 0.8,
      decks: 3,
      spin: 0.38,
      shape: [0.8, 0.8],
    },
    {
      from: [-0.66, 0.2, 52],
      to: [-0.74, 0.12, 50],
      size: 0.95,
      decks: 3,
      spin: 0.33,
      shape: [1.7, 0.6],
    },
  ],
  /** Points round a deck, how uneven its edge is, and how thick decks are, as shares of the piece's size. */
  round: 18,
  uneven: 0.45,
  thick: 0.035,
  /** How far apart decks are. */
  tall: 0.3,
  /** The hull runs round so much of it. */
  hull: 2.6,
  /** Wrung, bent and dented. */
  wrung: { twist: 0.5, bend: 0.16, dent: 0.07, each: 3.1 },
  /** How hot the torn ends still are: thick steel is dull red for minutes. */
  heat: 0.5,
  charred: 0.7,
} as const;

type Rng = ReturnType<typeof makeRng>;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** A part of the ship, about one unit in half its length, with as many decks as asked for. */
export function chunk(
  rng: Rng,
  decks: number,
  shape = [1, 1] as readonly [number, number],
): BufferGeometry {
  const f = new Faces(false);
  const { round, uneven, thick, tall, hull } = TUNING;
  const [long, wide] = [rng.range(0.92, 1.08) * shape[0], rng.range(0.55, 0.75) * shape[1]];
  const step = (tall * 4) / (decks + 1);
  const waves = Array.from({ length: 5 }, () => [rng.float() * 6.3, rng.normal()] as const);
  const rough = Array.from({ length: (decks + 1) * round }, () => rng.range(-1, 0.35));
  const isHull = (a: number) => a > Math.PI - hull / 2 && a < Math.PI + hull / 2;
  /** The edge of a deck: smooth under the hull, torn where the ship broke. */
  const edge = (d: number, k: number, share = 1) => {
    const a = ((k % round) / round) * Math.PI * 2;
    const torn = isHull(a) ? 0 : 1;
    const wave = waves.reduce(
      (s, [at, much], i) => s + 0.12 * much * Math.sin(a * (i + 1) + at),
      0,
    );
    const r = (1 + torn * (uneven * 0.6 * wave + uneven * rough[d * round + (k % round)]!)) * share;
    const y = (d - decks / 2) * step;
    const lean = 1 - 0.16 * (y / tall) ** 2 * 0.5;
    return v(Math.cos(a) * wide * r * lean, y, Math.sin(a) * long * r);
  };
  const up = v(0, 1, 0);
  for (let d = 0; d <= decks; d++)
    for (let k = 0; k < round; k++) {
      const tone = rng.range(0.35, 0.75);
      const q = [edge(d, k, 0.45), edge(d, k + 1, 0.45), edge(d, k + 1), edge(d, k)];
      const sag = rng.normal() * 0.05;
      q[2]!.y += sag;
      q[3]!.y += sag * 0.6;
      f.slab(q, up, thick * rng.range(0.7, 1.6), thick * 0.15, tone);
      const a = (k / round) * Math.PI * 2;
      // Beams under the deck stick out over its torn edge.
      if (!isHull(a) && rng.float() < 0.2) {
        const [from, to] = [edge(d, k, 0.5), edge(d, k, rng.range(1.02, 1.22))];
        to.y += rng.normal() * 0.05;
        strut(from.setY(from.y - 0.015), to, thick * 0.55, f, tone);
      }
      if (d === decks) continue;
      const [a0, a1, b1, b0] = [edge(d, k), edge(d, k + 1), edge(d + 1, k + 1), edge(d + 1, k)];
      if (isHull(a)) {
        // The hull: thick plates, and smaller ones on them, one of them loose now and then.
        const out = v(Math.cos(a), 0, Math.sin(a));
        f.slab([a0, a1, b1, b0], out, 0.06, 0.012, rng.range(0.8, 1.15));
        if (rng.float() < 0.6) {
          const lift = rng.float() < 0.25 ? 0.08 : 0.055;
          const [s0, s1] = [rng.range(0.05, 0.3), rng.range(0.6, 0.95)];
          const [low, high] = [a0.clone().lerp(b0, 0.15), a0.clone().lerp(b0, 0.8)];
          const [low1, high1] = [a1.clone().lerp(b1, 0.15), a1.clone().lerp(b1, 0.8)];
          const small = [
            low.clone().lerp(low1, s0),
            low.clone().lerp(low1, s1),
            high.clone().lerp(high1, s1),
            high.clone().lerp(high1, s0),
          ].map((p) => p.addScaledVector(out, lift));
          f.slab(small, out, 0.03, 0.008, rng.range(0.6, 1.2));
        }
        strut(edge(d, k, 0.95), edge(d + 1, k, 0.95), 0.022, f, 0.6);
        continue;
      }
      // Inside: the wall round the core, dark, and walls between rooms that end in a torn edge.
      const core = [0.5, 0.5].map((s, i) => edge(d + i, k, s));
      const next = [0.5, 0.5].map((s, i) => edge(d + i, k + 1, s));
      const out = v(Math.cos(a), 0, Math.sin(a));
      f.slab([core[0]!, next[0]!, next[1]!, core[1]!], out, 0.02, 0.004, rng.range(0.15, 0.45));
      if (rng.float() < 0.5) {
        const way = v(-Math.sin(a), 0, Math.cos(a));
        const [w0, w1] = [rng.range(0.7, 0.98), rng.range(0.6, 0.95)];
        const wall = [core[0]!, edge(d, k, w0), edge(d + 1, k, w1), core[1]!];
        f.slab(wall, way, 0.018, 0.004, rng.range(0.3, 0.8));
      }
    }
  return wring(f.done(), rng);
}

/** Nothing in it stays straight. Marks how near the torn ends each place is. */
function wring(g: BufferGeometry, rng: Rng): BufferGeometry {
  const { twist, bend, dent, each } = TUNING.wrung;
  const at = g.getAttribute('position');
  const [turn, over, side] = [rng.normal() * twist, rng.normal() * bend, rng.normal() * bend];
  const seeds = Array.from({ length: 6 }, () => rng.float() * 6.3);
  const wave = (k: number, q: number) => Math.sin(q * each + seeds[k]!);
  const far = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const a = turn * z;
    // The hull's side is at -x: there it is whole, and cold.
    far[i] = Math.min(1, Math.hypot(x * 0.9, y * 0.8, z)) * (x < -0.35 ? 0.72 : 1);
    at.setXYZ(
      i,
      x * Math.cos(a) - y * Math.sin(a) + over * z * z + dent * wave(0, y) * wave(1, z * 1.3),
      x * Math.sin(a) + y * Math.cos(a) + side * z * z + dent * wave(2, x) * wave(3, z),
      z + dent * wave(4, x * 0.8) * wave(5, y),
    );
  }
  g.setAttribute('aFar', new Float32BufferAttribute(far, 1));
  g.computeVertexNormals();
  return g;
}

/** Burnt, and still hot at the torn ends: the same dark crust with glowing cracks as on the hull. */
function burnt(size: number): MeshStandardMaterial {
  const m = plating({ color: '#5b5d62', cell: 0.3, wear: 1, metal: 0.6, rough: 0.6 });
  m.vertexColors = true;
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key} chunk ${size}`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    s.uniforms.tMarks = { value: marksTexture() };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFar; varying float vFar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFar = aFar;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vFar;\n${MOLTEN}`)
      .replace(
        '#include <opaque_fragment>',
        `{ float soot = smoothstep(0.35, 0.7, pf(vShip * 2.2 + 2.0) + 0.4 * (vFar - 0.4));
        outgoingLight *= 1.0 - ${TUNING.charred.toFixed(2)} * soot;
        float hot = ${TUNING.heat.toFixed(2)} * smoothstep(0.62, 1.0, vFar + 0.5 * (pf(vShip * 3.0) - 0.5)) * (0.7 + 0.6 * pf(vShip * 1.3 + 4.0));
        vec3 face = cross(dFdx(vShip), dFdy(vShip)); float skin;
        outgoingLight = tempered(outgoingLight, hot) + molten(hot, marksAt(vShip * ${size.toFixed(2)}, face / max(length(face), 1e-9)), abs(dot(normal, normalize(vViewPosition))), skin); }
        #include <opaque_fragment>`,
      );
  };
  return m;
}

export interface Wreck {
  group: Group;
  update(t: number): void;
}
/** They fly straight on, always as fast, and turn slowly. */
export function wreck(): Wreck {
  const rng = makeRng(derive(0, 'attack-mixed-wreck'));
  const group = new Group();
  const [first, last] = WINDOW_62;
  const all = TUNING.seen.map(({ from, to, size, decks, spin, shape }) => {
    const mesh = new Mesh(chunk(rng, decks, shape), burnt(size > 3 ? 2 : 1));
    mesh.scale.setScalar(size);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const start = inWindow62(first, from);
    const go = inWindow62(last, to)
      .sub(start)
      .divideScalar(last - first);
    const axis = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    const pose = new Quaternion().setFromAxisAngle(
      v(rng.normal(), rng.normal(), rng.normal()).normalize(),
      rng.float() * 6.3,
    );
    return { mesh, start, go, axis, pose, spin };
  });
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
