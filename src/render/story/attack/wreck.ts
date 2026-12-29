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
import { MOLTEN } from './melt';
import { inWindow62, SHOT, WINDOW_62 } from './script';

/**
 * What he sees from his window, as a mix: a few large pieces that one knows for parts of the ship, some chunks of middle
 * size at different distances, and space between them. Each is solid: hull on one side, and torn decks on the others.
 */
const TUNING = {
  /** Where each is in his window at its start and its end: across and up, -1 to 1, and how far away. Then its size, how
   * many decks it has, how fast it turns, and how hot
   * it still is deep inside. `faces`: where its torn side looks, to the right, up and to us, so that the sun shines into
   * it. `roll`: how it lies then. */
  seen: [
    {
      from: [0.7, -0.1, 40],
      to: [0.56, -0.28, 36],
      size: 5.0,
      decks: 6,
      spin: 0.07,
      shape: [1, 1],
      hot: 0.55,
      faces: [-0.35, 0.45, 0.82],
      roll: 0.5,
    },
    {
      from: [0.26, -0.56, 34],
      to: [0.06, -0.66, 32],
      size: 2.3,
      decks: 4,
      spin: 0.12,
      shape: [1.4, 0.75],
      hot: 0.45,
      faces: [0.5, 0.45, 0.74],
      roll: -0.6,
    },
    {
      from: [-0.34, 0.4, 48],
      to: [-0.46, 0.6, 45],
      size: 2.3,
      decks: 3,
      spin: 0.12,
      shape: [0.8, 1.2],
      hot: 0.35,
      faces: [0.6, 0.5, 0.62],
      roll: 1.2,
    },
    {
      from: [0.46, 0.66, 52],
      to: [0.36, 0.52, 48],
      size: 2.6,
      decks: 5,
      spin: 0.1,
      shape: [1.5, 0.9],
      hot: 0.5,
      faces: [0.3, 0.6, 0.74],
      roll: 2.2,
    },
    {
      from: [0.94, 0.62, 36],
      to: [0.88, 0.72, 34],
      size: 1.6,
      decks: 4,
      spin: 0.18,
      shape: [1, 0.7],
      hot: 0.35,
      faces: [-0.2, 0.6, 0.77],
      roll: 0.2,
    },
    {
      from: [0.02, -0.18, 70],
      to: [0.16, -0.14, 66],
      size: 1.9,
      decks: 3,
      spin: 0.22,
      shape: [1.3, 1],
      hot: 0.4,
      faces: [0.6, 0.3, 0.74],
      roll: 2.8,
    },
    {
      from: [0.55, -0.74, 26],
      to: [0.42, -0.98, 23],
      size: 0.9,
      decks: 3,
      spin: 0.3,
      shape: [0.8, 0.8],
      hot: 0.55,
      faces: [0.4, 0.6, 0.7],
      roll: 1.0,
    },
    {
      from: [-0.68, 0.16, 46],
      to: [-0.78, 0.06, 44],
      size: 1.3,
      decks: 3,
      spin: 0.25,
      shape: [1.6, 0.7],
      hot: 0.3,
      faces: [0.7, 0.4, 0.6],
      roll: -0.3,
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
  /** Smaller solid ones that have just come off the first and the fourth: how many each, how large, how far apart they drift. */
  crumbs: {
    of: [0, 0, 0, 1, 3],
    each: 3,
    size: [0.16, 0.55],
    apart: [0.09, 0.24],
    kinds: 4,
    hot: 0.35,
  },
  /** How black the inside and the hull are. */
  charred: [0.55, 0.3],
  /** The planet fills the sky below: its light on them. */
  planet: { from: [0.284, -0.853, 0.474], color: [0.5, 0.75, 1.15] },
  /** The ship's blue stripe, on what is left of its hull. */
  stripe: { at: 0.22, wide: 0.17, color: [0.2, 0.42, 0.85] },
} as const;

type Rng = ReturnType<typeof makeRng>;
const rgb = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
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
  const deep = new Float32Array(at.count);
  const skin = new Float32Array(at.count);
  const wide = Math.max(...Array.from({ length: at.count }, (_, i) => at.getX(i))) * 0.8;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const a = turn * z;
    // The hull's side is at -x: there it is whole, and cold.
    far[i] = Math.min(1, Math.hypot(x * 0.9, y * 0.8, z)) * (x < -0.35 ? 0.72 : 1);
    skin[i] = x < -0.35 * wide && Math.hypot(x / wide, z) > 0.62 ? 1 : 0;
    // Deep between the decks, next to the core: there the heat stays longest.
    deep[i] = x < -0.2 ? 0 : 1 - Math.min(1, Math.max(0, (Math.hypot(x / wide, z) - 0.45) / 0.35));
    at.setXYZ(
      i,
      x * Math.cos(a) - y * Math.sin(a) + over * z * z + dent * wave(0, y) * wave(1, z * 1.3),
      x * Math.sin(a) + y * Math.cos(a) + side * z * z + dent * wave(2, x) * wave(3, z),
      z + dent * wave(4, x * 0.8) * wave(5, y),
    );
  }
  g.setAttribute('aDeep', new Float32BufferAttribute(deep, 1));
  g.setAttribute('aSkin', new Float32BufferAttribute(skin, 1));
  g.setAttribute('aFar', new Float32BufferAttribute(far, 1));
  g.computeVertexNormals();
  return g;
}

/** Burnt black, with a little heat left deep inside. */
function burnt(heat: number): MeshStandardMaterial {
  const m = plating({ color: '#85888e', cell: 0.3, wear: 1, metal: 0.6, rough: 0.6 });
  m.vertexColors = true;
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key} chunk ${heat}`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aFar, aDeep, aSkin; varying float vFar, vDeep, vHull, vLong;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvFar = aFar; vDeep = aDeep; vHull = aSkin; vLong = position.z;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying float vFar, vDeep, vHull, vLong;\n${MOLTEN}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), ${rgb(TUNING.stripe.color)}, vHull * step(abs(vLong - ${TUNING.stripe.at.toFixed(3)}), ${TUNING.stripe.wide.toFixed(3)}));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ float soot = smoothstep(0.35, 0.7, pf(vShip * 2.2 + 2.0) + 0.4 * (vFar - 0.4));
        // The planet below is as wide as the sky: its light comes round the edges.
        vec3 faces = inverseTransformDirection(normal, viewMatrix);
        outgoingLight += diffuseColor.rgb * ${rgb(TUNING.planet.color)} * pow(0.5 + 0.5 * dot(faces, ${rgb(TUNING.planet.from)}), 2.0);
        outgoingLight *= 1.0 - mix(${TUNING.charred[0].toFixed(2)}, ${TUNING.charred[1].toFixed(2)}, vHull) * soot;
        // The torn ends are cold and dark by now. A dull red is left only deep between the decks, darker towards the open side.
        float hot = ${heat.toFixed(2)} * vDeep * vDeep * smoothstep(0.42, 0.72, pf(vShip * 2.6 + 8.0)) * (0.3 + 1.3 * pf(vShip * 7.0));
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
/** Turns a piece so that its torn side, +x, looks where it is asked to in his window. */
function posed([right, up, near]: readonly [number, number, number], roll: number): Quaternion {
  const mid = WINDOW_62[1] / 2;
  const [o, x, y, far] = (
    [
      [0, 0, 10],
      [1, 0, 10],
      [0, 1, 10],
      [0, 0, 11],
    ] as const
  ).map((at) => inWindow62(mid, at));
  const way = (p: Vector3) => p.sub(o!).normalize();
  const faces = v(0, 0, 0)
    .addScaledVector(way(x!), right)
    .addScaledVector(way(y!), up)
    .addScaledVector(way(far!), -near)
    .normalize();
  return new Quaternion()
    .setFromUnitVectors(v(1, 0, 0), faces)
    .multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), roll));
}

/** They fly straight on, always as fast, and turn slowly. */
export function wreck(): Wreck {
  const rng = makeRng(derive(0, 'attack-mixed-wreck'));
  const group = new Group();
  const [first, last] = WINDOW_62;
  const all: Piece[] = TUNING.seen.map(
    ({ from, to, size, decks, spin, shape, hot, faces, roll }) => {
      const mesh = new Mesh(chunk(rng, decks, shape), burnt(hot));
      mesh.scale.setScalar(size);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      const start = inWindow62(first, from);
      const go = inWindow62(last, to)
        .sub(start)
        .divideScalar(last - first);
      // It turns about where its torn side looks, more or less, so that one goes on looking into it.
      const axis = v(1, 0, 0).applyQuaternion(posed(faces, roll));
      axis.addScaledVector(v(rng.normal(), rng.normal(), rng.normal()), 0.25).normalize();
      const pose = posed(faces, roll);
      return { mesh, start, go, axis, pose, spin };
    },
  );
  const { crumbs } = TUNING;
  const small = Array.from({ length: crumbs.kinds }, () =>
    chunk(rng, 2, [rng.range(0.7, 1.7), rng.range(0.6, 1.2)]),
  );
  const cold = burnt(TUNING.crumbs.hot);
  crumbs.of.forEach((from, k) => {
    for (let i = 0; i < crumbs.each; i++) {
      const parent = all[from]!;
      const mesh = new Mesh(small[(k + i) % small.length]!, cold);
      mesh.scale.setScalar(rng.range(...crumbs.size) * (from === 0 ? 1 : 0.7));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      const size = parent.mesh.scale.x;
      const way = v(rng.normal(), rng.normal(), rng.normal()).normalize();
      all.push({
        mesh,
        start: parent.start.clone().addScaledVector(way, size * rng.range(1.05, 1.7)),
        go: parent.go.clone().addScaledVector(way, size * rng.range(...crumbs.apart)),
        axis: v(rng.normal(), rng.normal(), rng.normal()).normalize(),
        pose: new Quaternion().setFromAxisAngle(way, rng.float() * 6.3),
        spin: rng.range(0.2, 0.9),
      });
    }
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
