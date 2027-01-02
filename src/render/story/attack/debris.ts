import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  Group,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Quaternion,
  TubeGeometry,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { Faces, strut } from '../study/armour';
import { plating } from '../study/hull';
import { PROPOSED, SHOT, TANK, WHEN } from './script';
import { cutUp } from './weld';

/** What a ship leaves behind that is not plates: whole rooms, bent girders, ribs with rags of skin on them, cables. */
const TUNING = {
  kinds: { skins: 6, girders: 7, ribs: 6, cables: 5 },
  /** Pieces that fly off anywhere, and how fast. */
  many: 34,
  speed: [2.2, 13],
  spin: [0.05, 0.5],
  size: [0.7, 1.7],
  /** Small ones that fly fast and tumble. Fire stands on their torn ends. */
  thrown: { speed: [9, 24], spin: [1.1, 3], size: [0.6, 1.2], clear: 0.7 },
  /** Blocks of rooms broken out of the decks: how many kinds, how many fly, how fast. */
  blocks: { kinds: 5, many: 12, speed: [2, 7.5], turned: [3] },
  /** How far a block is wrung and bent along its length, how deep its dents are, and how close together. */
  wrung: { twist: 0.3, bend: 0.11, dent: 0.3, each: 2.1 },
  /**
   * The ends of the pieces that pass close by went soft in the fire: which share of the length, how far they curl over,
   * how crooked and lumpy they are, how much they draw together, and how short their edges must be to bend.
   */
  soft: { from: 0.42, curl: 1.5, crooked: 0.34, lumps: 0.05, draws: 0.45, edge: 0.22, near: 3 },
  /** Torn ends glow and cool in about so many seconds: from white hot to dark red. */
  cools: 4.2,
  hot: 2.4,
  /** Pieces that drift through the last two pictures: when, and where they are then. */
  seen: [
    { at: WHEN.blast + 3.35, place: [-31.3, 1.6, -31.6], size: 0.8, kind: 'block' },
    { at: WHEN.blast + 3.95, place: [-38.3, 10, -15.8], size: 0.8, kind: 'skin' },
    { at: WHEN.blast + 5.25, place: [-31.3, 6.1, -29.1], size: 0.7, kind: 'girder' },
    { at: SHOT.s62 + 1.2, place: [-32.6, 6.9, 0.4], size: 1.5, kind: 'block' },
    { at: SHOT.s62 + 2.6, place: [-33, 3, -9], size: 1.2, kind: 'rib' },
    { at: SHOT.s62 + 3, place: [-28.4, 3.4, 9.6], size: 1.6, kind: 'skin' },
    { at: SHOT.s64 + 2, place: [-30, 12, -72], size: 1.3, kind: 'block' },
    { at: SHOT.s64 + 3.5, place: [-14, 4, -66], size: 1.7, kind: 'girder' },
    { at: SHOT.s64 + 1, place: [-44, 22, -58], size: 1.1, kind: 'block' },
  ],
  /** The piece that strikes his ship: which girder, how large, how hot still, and round what it turns. */
  chip: { which: 2, size: 0.3, hot: 0.55, axis: [0.4, 1, 0.3] },
  /** How black the fire left the pieces, at least and at most. */
  charred: [0, 0.62],
  /** Burnt black, it goes by close to the lens when all is quiet again, before the planet. */
  last: { at: WHEN.blast + 4.55, place: [-40.3, 5.4, -23.8], size: 0.8, color: '#0b0b0c' },
} as const;

/** How many of the small ones there are. */
export const THROWN = 16;
/** None of them comes straight at the lens of the last blast. */
const LENS = new Vector3(-0.85, 0.12, -0.5).normalize();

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
/** Some rooms of the decks, broken out as one: floors, walls, pipes, what stood in them, and hull on one side. */
function block(rng: Rng): Faces {
  const f = new Faces(false);
  const [floors, bays] = [rng.int(2, 4), rng.int(3, 6)];
  const [tall, long, half] = [0.62, 0.78, rng.range(0.75, 1.15)];
  const at = (x: number, d: number, k: number) =>
    v(x, (d - floors / 2) * tall, (k - bays / 2) * long);
  // What is far from the middle is more likely gone.
  const holds = (d: number, k: number) =>
    Math.hypot((d + 0.5) / floors - 0.5, (k + 0.5) / bays - 0.5) < rng.range(0.42, 0.85);
  const [up, along, out] = [v(0, 1, 0), v(0, 0, 1), v(-1, 0, 0)];
  const box = (mid: Vector3, w: number, h: number, l: number, tone: number) => {
    const [a, b] = [mid.x - w / 2, mid.x + w / 2];
    const [c, d] = [mid.z - l / 2, mid.z + l / 2];
    const y = mid.y;
    f.slab([v(a, y, c), v(b, y, c), v(b, y, d), v(a, y, d)], up, h, Math.min(w, h, l) * 0.1, tone);
  };
  for (let d = 0; d <= floors; d++)
    for (let k = 0; k < bays; k++) {
      if (!holds(Math.min(d, floors - 1), k)) continue;
      // The floor ends in a torn edge on the open side, with its beams sticking out.
      const [e0, e1] = [half * rng.range(0.35, 1), half * rng.range(0.35, 1)];
      f.slab(
        [at(-half, d, k), at(e0, d, k), at(e1, d, k + 0.98), at(-half, d, k + 0.98)],
        up,
        0.045,
        0.008,
        rng.range(0.4, 0.85),
      );
      for (const s of [0.15, 0.5, 0.85]) {
        const a = at(-half, d, k + s).setY((d - floors / 2) * tall - 0.035);
        const bent = v(rng.normal() * 0.03, rng.normal() * 0.12, rng.normal() * 0.08);
        const end = a.clone().setX(Math.max(e0, e1) + rng.float() * 0.45);
        strut(a, end.add(bent), 0.045, f, rng.range(0.4, 0.8));
      }
      if (d === floors) continue;
      const wall = half * rng.range(0.1, 0.95);
      if (rng.float() < 0.8)
        f.slab(
          [
            at(-half, d, k),
            at(wall, d, k),
            at(wall * rng.range(0.5, 1), d + 0.96, k),
            at(-half, d + 0.96, k),
          ],
          along,
          0.03,
          0.006,
          rng.range(0.5, 1),
        );
      // Its share of the hull: two layers of plate on ribs.
      if (rng.float() < 0.85) {
        const lift = rng.float() < 0.25 ? rng.range(0.05, 0.3) : 0;
        const [x, tone] = [-half - 0.05, rng.range(0.75, 1.15)];
        const q = [
          at(x, d, k + 0.02),
          at(x, d, k + 0.98),
          at(x - lift, d + 0.98, k + 0.98),
          at(x - lift, d + 0.98, k + 0.02),
        ];
        f.slab(q, out, 0.07, 0.014, tone);
        const [m0, m1] = [rng.range(0.1, 0.4), rng.range(0.6, 0.9)];
        const y = d + rng.range(0.15, 0.4);
        f.slab(
          [
            at(x - 0.07, y, k + m0),
            at(x - 0.07, y, k + m1),
            at(x - 0.07 - lift, y + 0.4, k + m1),
            at(x - 0.07 - lift, y + 0.4, k + m0),
          ],
          out,
          0.04,
          0.01,
          tone * rng.range(0.6, 1.2),
        );
      }
      strut(at(-half, d, k), at(-half, d + 1, k), 0.07, f, 0.6);
      // Pipes under the ceiling, and lockers, tables and bunks that hold on to the floor.
      for (let i = 0; i < 3; i++) {
        const x = -half + 0.12 + i * 0.09;
        const sag = v(0, -rng.float() * 0.12, 0);
        strut(at(x, d + 0.86, k), at(x, d + 0.86, k + 1).add(sag), 0.026, f, rng.range(0.4, 1.1));
      }
      for (let i = rng.int(1, 4); i > 0; i--) {
        const [w, h, l] = [rng.range(0.1, 0.3), rng.range(0.08, 0.34), rng.range(0.1, 0.36)];
        const mid = at(rng.range(-half + 0.2, half * 0.35), d, k + rng.range(0.25, 0.75));
        box(mid.setY(mid.y + 0.045), w, h, l, rng.range(0.45, 1.2));
      }
    }
  return f;
}
/** Marks how near its torn ends each place of a piece is, 0 in its middle and 1 at its farthest. */
function ends(g: BufferGeometry): BufferGeometry {
  g.computeBoundingSphere();
  const { center, radius } = g.boundingSphere!;
  const at = g.getAttribute('position');
  const p = new Vector3();
  const far = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++)
    far[i] = p.fromBufferAttribute(at, i).distanceTo(center) / radius;
  g.setAttribute('aFar', new Float32BufferAttribute(far, 1));
  return g;
}
/** Wrings and crushes a piece, so that nothing in it is straight or square any more: most of all at its ends. */
function wrung(g: BufferGeometry, rng: Rng): BufferGeometry {
  const { twist, bend, dent, each } = TUNING.wrung;
  const at = g.getAttribute('position');
  const [turn, over, side] = [rng.normal() * twist, rng.normal() * bend, rng.normal() * bend];
  const seeds = Array.from({ length: 6 }, () => rng.float() * 6.3);
  const p = v(0, 0, 0);
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    const { x, y, z } = p;
    const a = turn * z;
    const out = Math.min(1.5, p.length() * 0.6) * dent;
    const wave = (k: number, q: number) => Math.sin(q * each + seeds[k]!);
    at.setXYZ(
      i,
      x * Math.cos(a) - y * Math.sin(a) + over * z * z + out * wave(0, y) * wave(1, z * 1.3),
      x * Math.sin(a) + y * Math.cos(a) + side * z * z + out * wave(2, x) * wave(3, z),
      z + out * wave(4, x * 0.8) * wave(5, y),
    );
  }
  g.computeVertexNormals();
  return g;
}
/** The same piece after its two ends melted: they curl over, each its own way, and draw together into lumps. */
export function softened(from: BufferGeometry, rng: Rng): BufferGeometry {
  const { from: start, curl, crooked, lumps, draws, edge } = TUNING.soft;
  from.computeBoundingBox();
  const { min, max } = from.boundingBox!;
  const [mid, half] = [(min.z + max.z) / 2, (max.z - min.z) / 2];
  const isEnd = (z: number) => Math.abs(z - mid) / half > start;
  const [place, tone] = [from.getAttribute('position'), from.getAttribute('color')];
  const [p, c]: number[][] = [[], []];
  for (let i = 0; i < place.count; i += 3) {
    const t = [i, i + 1, i + 2].flatMap((k) => [place.getX(k), place.getY(k), place.getZ(k)]);
    const parts = isEnd(t[2]!) || isEnd(t[5]!) || isEnd(t[8]!) ? cutUp(t, edge) : t;
    for (let k = 0; k < parts.length; k += 3) {
      p!.push(parts[k]!, parts[k + 1]!, parts[k + 2]!);
      c!.push(tone.getX(i), tone.getY(i), tone.getZ(i));
    }
  }
  const ways = [-1, 1].map((side) => ({ side, turn: rng.float() * 6.3, far: rng.range(0.6, 1) }));
  const seeds = Array.from({ length: 6 }, () => rng.float() * 6.3);
  const wave = (k: number, q: number) => Math.sin(q + seeds[k]!);
  for (let i = 0; i < p!.length; i += 3) {
    const [x, y, z] = [p![i]!, p![i + 1]!, p![i + 2]!];
    const { side, turn, far } = ways[z < mid ? 0 : 1]!;
    const d = Math.max(0, Math.abs(z - mid) / half - start) / (1 - start);
    if (d <= 0) continue;
    // Strands draw together toward the tip, and swell there into a lump.
    const thin = 1 - draws * d * d;
    const [lx, ly] = [wave(0, y * 23 + z * 9), wave(1, x * 21 + z * 11)];
    const px = x * thin + d * d * crooked * wave(2, z * 2.7 + y) + d * lumps * lx;
    const py = y * thin + d * d * crooked * wave(3, z * 2.3 + x) + d * lumps * ly;
    // The end runs along a circle: it bends more and more, and doesn't get longer.
    const long = half * (1 - start);
    const a = curl * far * d;
    const [go, over] = a > 1e-3 ? [Math.sin(a) / a, (1 - Math.cos(a)) / a] : [1, 0];
    const out = px * Math.cos(turn) + py * Math.sin(turn);
    const shift = over * d * long - out * (1 - Math.cos(a));
    p![i] = px + shift * Math.cos(turn);
    p![i + 1] = py + shift * Math.sin(turn);
    p![i + 2] = mid + side * (half * start + go * d * long - out * Math.sin(a));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p!, 3));
  g.setAttribute('color', new Float32BufferAttribute(c!, 3));
  g.computeVertexNormals();
  return ends(g);
}
/** Metal that was torn a moment ago: its ends glow, unevenly, and cool from white over orange to a dark red. */
function cooling(m: MeshStandardMaterial, heat: { value: number }): void {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key} cooling`;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    s.uniforms.uHeat = heat;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFar; varying float vFar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFar = aFar;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFar; uniform float uHeat;')
      .replace(
        '#include <opaque_fragment>',
        `// The fire went over it: black towards its torn ends, with bare steel left in between.
        outgoingLight *= 1.0 - mix(${TUNING.charred[0].toFixed(2)}, ${TUNING.charred[1].toFixed(2)}, smoothstep(0.35, 0.7, pf(vShip * vec3(1.1, 1.1, 0.5) + 2.0) + 0.3 * (vFar - 0.4)));
        if (uHeat > 0.003) {
          float rough = pf(vShip * 4.2) * 0.7 + pf(vShip * 11.0) * 0.3;
          // Thick parts keep their heat, thin ones are dark at once.
          float hot = clamp((smoothstep(0.5, 1.0, vFar) * 0.6 + rough * 1.1 - 0.84) * 2.2, 0.0, 1.0) * pow(uHeat, 0.6 + 2.6 * pf(vShip * 1.7 + 4.0));
          outgoingLight += (mix(vec3(0.42, 0.014, 0.0), vec3(2.0, 0.36, 0.03), smoothstep(0.08, 0.5, hot)) + vec3(2.6, 2.0, 1.0) * smoothstep(0.55, 0.95, hot)) * smoothstep(0.004, 0.09, hot) * ${TUNING.hot.toFixed(1)} * hot;
        }
        #include <opaque_fragment>`,
      );
  };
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

export interface Float {
  kind: 'block' | 'skin' | 'girder' | 'rib';
  which: number;
  size: number;
  at: Vector3;
  turned: Quaternion;
}
export interface Debris {
  group: Group;
  /** Holds the one piece of the other film. */
  lone: Group;
  /** The small ones that are thrown far out. */
  thrown: Object3D[];
  /** One more piece, for another film: it is where it is told to be. */
  piece(now: { at: Vector3; turned: number } | undefined): void;
  /** Cold pieces that float in the way of a ship, for another film. */
  floats(now: readonly Float[] | undefined): void;
  /** `sheets`: only every so manyth sheet, rib and girder is there, and no block of rooms. They are so large then. */
  update(t: number, sheets?: { each: number; size: number }): void;
}
export function debris(): Debris {
  const rng = makeRng(derive(0, 'attack-debris'));
  const steel = plating({ color: '#5b5d62', cell: 0.5, wear: 1, metal: 0.6, rough: 0.6 });
  steel.vertexColors = true;
  const rubber = plating({ color: '#17181b', cell: 0.6, wear: 0.4, metal: 0.1, rough: 0.7 });
  const heat = { value: 0 };
  cooling(steel, heat);
  const bent = (g: BufferGeometry) => wrung(g, lot);
  // Rooms and dents are drawn by their own lot, so that all the rest stays where it was.
  const lot = makeRng(derive(0, 'attack-rooms'));
  const { skins, girders, ribs, cables } = TUNING.kinds;
  const shapes = [
    ...Array.from({ length: skins }, () => ({ g: ends(bent(skin(rng).done())), m: steel })),
    ...Array.from({ length: girders }, () => ({ g: ends(girder(rng).done()), m: steel })),
    ...Array.from({ length: ribs }, () => ({ g: ends(rib(rng).done()), m: steel })),
    ...Array.from({ length: cables }, () => ({ g: cable(rng).toNonIndexed(), m: rubber })),
  ];
  const blocks = Array.from({ length: TUNING.blocks.kinds }, () => ({
    ...{ g: ends(bent(block(lot).done())), m: steel },
  }));
  const kindOf = {
    ...{ block: blocks, skin: shapes.slice(0, skins) },
    ...{ girder: shapes.slice(skins, skins + girders) },
    rib: shapes.slice(skins + girders, skins + girders + ribs),
  };
  const group = new Group();
  const pick = (range: readonly [number, number]) =>
    range[0] + (range[1] - range[0]) * rng.float() ** 1.6;
  const make = (go: Vector3, size: number, i: number, from: typeof shapes = shapes) => {
    const { g, m } = from[i % from.length]!;
    const mesh = new Mesh(g, m);
    mesh.scale.setScalar(size);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const axis = v(rng.normal(), rng.normal(), rng.normal()).normalize();
    const start = new Quaternion().setFromAxisAngle(axis.clone().cross(go).normalize(), i * 1.7);
    return { mesh, go, axis, start, spin: pick(TUNING.spin), whole: size };
  };
  const all = [
    ...Array.from({ length: TUNING.many }, (_, i) => {
      const way = v(rng.normal(), rng.normal(), rng.normal() * 1.3 - 0.3).normalize();
      return make(way.multiplyScalar(pick(TUNING.speed)), pick(TUNING.size), i);
    }),
    ...TUNING.seen.map(({ at, place, size, kind }, i) =>
      make(
        v(...(place as readonly [number, number, number]))
          .sub(TANK)
          .divideScalar(at - WHEN.blast),
        size,
        i,
        kindOf[kind],
      ),
    ),
    ...Array.from({ length: TUNING.blocks.many }, (_, i) => {
      const way = v(lot.normal(), lot.normal(), lot.normal() * 1.3 - 0.3).normalize();
      const { speed, turned } = TUNING.blocks;
      // Left alone, these would hang before the claw's heart when he looks at it from his window.
      if ((turned as readonly number[]).includes(i)) way.negate();
      const [slow, fast] = speed;
      const go = slow + (fast - slow) * lot.float() ** 1.6;
      return make(way.multiplyScalar(go), pick(TUNING.size), i, blocks);
    }),
  ];
  const { last, soft } = TUNING;
  // The nearest ones are seen well enough to show what the fire did to them.
  const heatLot = makeRng(derive(0, 'attack-soft'));
  if (PROPOSED.space)
    for (const { mesh } of all.slice(TUNING.many, TUNING.many + soft.near))
      mesh.geometry = softened(mesh.geometry, heatLot);
  const burnt = plating({ color: last.color, cell: 0.5, wear: 0.3, metal: 0.2, rough: 0.9 });
  burnt.vertexColors = true;
  cooling(burnt, heat);
  const way = v(...last.place)
    .sub(TANK)
    .divideScalar(last.at - WHEN.blast);
  all.push(
    make(way, last.size, 1, [
      { g: PROPOSED.space ? softened(shapes[1]!.g, heatLot) : shapes[1]!.g, m: burnt },
    ]),
  );
  const thrown = Array.from({ length: THROWN }, (_, i) => {
    const { speed, spin, size, clear } = TUNING.thrown;
    const to = v(0, 0, 0);
    do to.set(lot.normal(), lot.normal(), lot.normal()).normalize();
    while (to.dot(LENS) > clear);
    const one = make(to.multiplyScalar(lot.range(...speed)), lot.range(...size), i * 3);
    one.spin = lot.range(...spin);
    return one;
  });
  all.push(...thrown);
  const { chip } = TUNING;
  const its = { value: chip.hot };
  const still = plating({ color: '#5b5d62', cell: 0.5, wear: 1, metal: 0.6, rough: 0.6 });
  still.vertexColors = true;
  cooling(still, its);
  const one = new Mesh(kindOf.girder[chip.which]!.g, still);
  one.scale.setScalar(chip.size);
  one.visible = false;
  const lone = new Group().add(one);
  const grey = plating({ color: '#5b5d62', cell: 0.5, wear: 1, metal: 0.6, rough: 0.6 });
  grey.vertexColors = true;
  cooling(grey, { value: 0 });
  const cold: Mesh[] = [];
  const over = v(...chip.axis).normalize();
  const turn = new Quaternion();
  return {
    group,
    thrown: thrown.map(({ mesh }) => mesh),
    lone,
    piece(now) {
      one.visible = now !== undefined;
      if (!now) return;
      one.position.copy(now.at);
      one.quaternion.setFromAxisAngle(over, now.turned);
    },
    floats(now) {
      for (const one of cold) one.visible = false;
      for (const [i, { kind, which, size: large, at, turned }] of (now ?? []).entries()) {
        const all = kindOf[kind];
        const mesh = cold[i] ?? new Mesh(undefined, grey);
        cold[i] = mesh;
        mesh.geometry = all[which % all.length]!.g;
        mesh.castShadow = mesh.receiveShadow = true;
        lone.add(mesh);
        mesh.visible = true;
        mesh.position.copy(at);
        mesh.quaternion.copy(turned);
        mesh.scale.setScalar(large);
      }
    },
    update(t, sheets) {
      const age = t - WHEN.blast;
      group.visible = age > 0;
      if (age <= 0) return;
      heat.value = Math.exp(-age / TUNING.cools);
      for (const [i, { mesh, go, axis, start, spin, whole }] of all.entries()) {
        mesh.visible = !sheets || (i < TUNING.many && i % sheets.each === 0);
        if (!mesh.visible) continue;
        mesh.scale.setScalar(whole * (sheets?.size ?? 1));
        mesh.position.copy(TANK).addScaledVector(go, age);
        mesh.quaternion.copy(start).premultiply(turn.setFromAxisAngle(axis, spin * age));
      }
    },
  };
}
