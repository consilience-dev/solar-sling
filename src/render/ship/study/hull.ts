import {
  AdditiveBlending,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  type IUniform,
  LatheGeometry,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  PointLight,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';
import { crew, Grid, glow, type P3, plate, steps } from './model';

/** The parts that the ship shapes of round 2 are made of. Axes: +y up, -z forward, +x right. */

const TAU = Math.PI * 2;
export const metal = (p: MeshPhysicalMaterialParameters) =>
  new MeshPhysicalMaterial({ metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03, ...p });

export interface Form {
  /** The right half of the outline from above, nose to tail: x and z. */
  outline: readonly (readonly [number, number])[];
  /** The opening of the cabin: half width, half length, middle. */
  cabin: { wide: number; long: number; at: number; glass: number };
  /** How high the hull stands at the cabin, how deep it goes, and how full it is at nose and tail. */
  high: number;
  deep: number;
  full: readonly [number, number];
}
export type Surface = (r: number, a: number, h?: number) => P3;

/** Two smooth skins from the outline: the upper from the cabin's edge to the rim, the lower from the keel. */
export function skins(f: Form): { top: Surface; bottom: Surface; rim: (a: number) => P3 } {
  const half = f.outline.map(([x, z]) => new Vector3(x, 0, z));
  const mirrored = half
    .slice(1, -1)
    .reverse()
    .map((p) => new Vector3(-p.x, 0, p.z));
  const line = new CatmullRomCurve3([...half, ...mirrored], true, 'centripetal').getPoints(1600);
  const table = line
    .map((p) => ({ p, a: (Math.atan2(p.x, f.cabin.at - p.z) + TAU) % TAU }))
    .sort((x, y) => x.a - y.a);
  const n = 720;
  const even = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const next = table.findIndex((t) => t.a >= a);
    const hi = table[Math.max(next, 0)]!;
    const lo = table[(next <= 0 ? table.length : next) - 1]!;
    const gap = (hi.a - lo.a + TAU) % TAU || 1;
    return lo.p.clone().lerp(hi.p, Math.min(1, ((a - lo.a + TAU) % TAU) / gap));
  });
  const rim = (a: number): P3 => {
    const t = ((((a / TAU) % 1) + 1) % 1) * n;
    const i = Math.floor(t);
    const p = even[i % n]!.clone().lerp(even[(i + 1) % n]!, t - i);
    return [p.x, 0, p.z];
  };
  const power = (a: number) => {
    const back = 0.5 - 0.5 * Math.cos(a);
    return f.full[0] + (f.full[1] - f.full[0]) * back;
  };
  const top: Surface = (r, a, h = 0) => {
    const [x, , z] = rim(a);
    const cx = f.cabin.wide * Math.sin(a);
    const cz = f.cabin.at - f.cabin.long * Math.cos(a);
    const y = f.high * Math.max(0, 1 - r ** power(a)) ** 0.8;
    return [cx + (x - cx) * r, y + h, cz + (z - cz) * r];
  };
  const bottom: Surface = (r, a, h = 0) => {
    const [x, , z] = rim(a);
    const y = -f.deep * Math.max(0, 1 - r ** (power(a) + 0.6)) ** 0.7;
    return [x * r, y - h, f.cabin.at + (z - f.cabin.at) * r];
  };
  return { top, bottom, rim };
}

export interface Paint {
  hull: Material;
  second: Material;
  accent: Material;
  belly: Material;
  trim: Material;
  dark: Material;
  /** The light of the engines, and of the seams if they shine. */
  power: string;
  seam?: Color;
}

/** What moves in the engines: the time in seconds, and the push from 0, adrift, to 1. The ship has it in `userData.drive`. */
export interface Drive {
  uTime: IUniform<number>;
  uPush: IUniform<number>;
}

/** Chance that repeats, for shaders that crackle. */
const CHANCE = 'float h1(float x) { return fract(sin(x * 91.345) * 47453.5453); }';

export class Yard {
  readonly ship = new Group();
  readonly drive: Drive = { uTime: { value: 0 }, uPush: { value: 1 } };
  constructor() {
    this.ship.userData.drive = this.drive;
  }
  add(g: BufferGeometry, m: Material, shadow = true, to: Group = this.ship) {
    const mesh = new Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = shadow;
    to.add(mesh);
    return mesh;
  }

  hull(
    f: Form,
    c: Paint,
    rows: readonly number[],
    cuts: readonly number[],
    pick: (row: number, i: number) => Material,
  ) {
    const s = skins(f);
    const round = steps(0, TAU, 240);
    const under = new Grid();
    under.add(round, steps(0, 1, 32), (a, r) => s.top(r, a, -0.005));
    this.add(under.build(), c.seam ? glow(c.seam, 1) : c.dark);
    const below = new Grid();
    below.add(round, steps(0, 1, 32), (a, r) => s.bottom(r, a), true);
    this.add(below.build(), c.belly);
    const by = new Map<Material, Grid>();
    rows.slice(1).forEach((to, row) => {
      const n = cuts[row]!;
      for (let i = 0; i < n; i++) {
        const m = pick(row, i);
        if (!by.has(m)) by.set(m, new Grid());
        // The first plate of a row lies across the nose.
        const at = (k: number) => ((k - 0.5) / n) * TAU;
        const opt = { thick: 0.007, gap: 0.0022, bevel: 0.007 };
        plate(by.get(m)!, s.top, rows[row]!, to, at(i), at(i + 1), opt);
      }
    });
    for (const [m, g] of by) this.add(g.build(), m);
    return s;
  }

  /**
   * What tells the front from the back in any roll: a warm nose above and below against the cold light of the engines, and
   * lights under the belly that point ahead.
   */
  nose(f: Form, s: ReturnType<typeof skins>, m: Material) {
    const { wide, from, lift, chevrons } = NOSE;
    const cap = new Grid();
    const opt = { thick: 0.012, gap: 0.002, bevel: 0.008 };
    plate(cap, (r, a, h = 0) => s.top(r, a, h + lift), from, 0.985, -wide, wide, opt);
    // Turned round, for it is seen from below.
    plate(cap, (r, a, h = 0) => s.bottom(r, -a, h + lift), from, 0.985, -wide, wide, opt);
    this.add(cap.build(), m);
    /** The place under the belly at x, and so far ahead of the cabin's middle. */
    const under = (x: number, ahead: number) => {
      const a = Math.atan2(x, ahead);
      const [rx, , rz] = s.rim(a);
      return new Vector3(
        ...s.bottom(Math.hypot(x, ahead) / Math.hypot(rx, rz - f.cabin.at), a, 0.012),
      );
    };
    for (const { ahead, k } of chevrons) {
      const points = steps(-1, 1, 24).map((t) =>
        under(t * NOSE.half, ahead - Math.abs(t) * NOSE.back),
      );
      const line = new CatmullRomCurve3(points, false, 'catmullrom', 0.1);
      this.add(new TubeGeometry(line, 48, NOSE.thick, 8), glow(NOSE.color, k), false);
    }
  }

  /** A bright line of metal all round the edge, with the side lights let into it. */
  band(rim: (a: number) => P3, m: Material, size = 0.024) {
    const sweep = (from: number, to: number, r: number, h: number) => {
      const g = new Grid();
      const us = steps(from, to, Math.max(12, Math.ceil((to - from) / 0.01)));
      g.add(
        us,
        steps(-Math.PI, Math.PI, 20),
        (a, t) => {
          const [p, q, w] = [rim(a - 0.004), rim(a + 0.004), rim(a)];
          const [dx, dz] = [q[0] - p[0], q[2] - p[2]];
          const l = Math.hypot(dx, dz) || 1;
          const out = r * Math.cos(t);
          return [w[0] - (dz / l) * -out, h * Math.sin(t), w[2] + (dx / l) * -out];
        },
        true,
      );
      return g.build();
    };
    this.add(sweep(0, TAU, size, size * 0.9), m);
    this.add(sweep(1.35, 2.15, size * 1.12, size * 0.28), glow('#19ff6e', 2.6), false);
    this.add(sweep(TAU - 2.15, TAU - 1.35, size * 1.12, size * 0.28), glow('#ff1a26', 2.6), false);
  }

  /** The cabin: a long drop of glass over the crew, in a frame of metal. */
  cabin(f: Form, c: Paint, size = 1) {
    const { wide, long, at, glass } = f.cabin;
    const g = new Group();
    g.position.set(0, f.high, at);
    this.ship.add(g);
    const frame = new Mesh(new TorusGeometry(1, 0.045, 20, 160), c.trim);
    frame.rotation.x = Math.PI / 2;
    frame.scale.set(wide, long, 0.45);
    frame.castShadow = true;
    const lamp = new Mesh(new TorusGeometry(0.93, 0.01, 8, 160), glow(c.power, 1.6));
    lamp.rotation.x = Math.PI / 2;
    lamp.scale.set(wide, long, 0.45);
    lamp.position.y = 0.008;
    const floor = new Mesh(new CylinderGeometry(0.99, 0.9, 0.02, 80), c.dark);
    floor.scale.set(wide, 1, long);
    floor.position.y = -0.03;
    const people = new Group();
    crew(people);
    people.scale.setScalar(size);
    people.position.set(0, -0.225 * size, 0.02);
    const warm = new PointLight('#ffd9b0', 0.4, 1.2, 2);
    warm.position.set(0, glass * 0.8, 0);
    const shell = new Mesh(
      new SphereGeometry(0.985, 120, 60, 0, TAU, 0, Math.PI / 2),
      new MeshPhysicalMaterial({
        ...{ color: '#000000', roughness: 0.02, metalness: 0, transparent: true },
        ...{ blending: AdditiveBlending, clearcoat: 1, clearcoatRoughness: 0.01, ior: 1.7 },
        ...{ specularIntensity: 1, depthWrite: false },
      }),
    );
    shell.userData.mirrors = 9;
    shell.scale.set(wide, glass, long);
    shell.renderOrder = 5;
    g.add(frame, lamp, floor, people, warm, shell);
  }

  /** A small round engine: a ring of metal round a disc of blue fire with sparks that run over it. */
  engine(x: number, y: number, z: number, r: number, c: Paint, seed: string, long = 0.3) {
    const e = new Group();
    e.position.set(x, y, z);
    this.ship.add(e);
    const make = (points: [number, number][], m: Material) => {
      const own = m.clone();
      own.side = DoubleSide;
      const g = new LatheGeometry(
        points.map(([a, b]) => new Vector2(a * r, b)),
        96,
      );
      this.add(g, own, true, e).rotation.x = Math.PI / 2;
    };
    make(
      [
        [0.02, -long],
        [0.45, -long * 0.93],
        [0.8, -long * 0.7],
        [1.02, -long * 0.35],
        [1.1, -0.03],
      ],
      c.hull,
    );
    make(
      [
        [1.1, -0.028],
        [1.2, -0.02],
        [1.24, 0.0],
        [1.2, 0.024],
        [1.1, 0.03],
        [1.02, 0.022],
        [0.98, -0.03],
      ],
      c.trim,
    );
    const fire = new ShaderMaterial({
      uniforms: {
        ...this.drive,
        uC: { value: new Color(c.power) },
        uSeed: { value: x > 0 ? 3.1 : 8.7 },
      },
      vertexShader:
        'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; uniform float uSeed; uniform float uTime; uniform float uPush; varying vec2 vP;
        ${CHANCE}
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.1 + 5.3; a *= 0.5; } return s; }
        void main() {
          float d = length(vP);
          // The sparks jump to a new place many times a second, and creep in between.
          float beat = uTime * 17.0 + uSeed;
          float jump = floor(beat);
          vec2 q = vP * 2.4 + uSeed + 7.0 * vec2(h1(jump), h1(jump + 0.5)) * step(0.5, uTime) + 0.6 * uTime;
          float flash = 0.55 + 0.75 * h1(jump + 0.25) * (1.0 - 0.5 * fract(beat));
          vec2 bend = vec2(fbm(q * 1.7), fbm(q * 1.7 + 9.0)) - 0.5;
          float a = abs(fbm(q + bend * 2.2) - 0.5);
          float b = abs(fbm(q * 1.3 + 17.0 - bend * 2.0) - 0.48);
          float spark = 0.010 / (a + 0.006) + 0.007 / (b + 0.006);
          float core = exp(-d * d * 7.0);
          float rings = 0.5 + 0.5 * cos(d * 26.0);
          vec3 c = uC * (0.35 + 0.5 * rings * d + 1.6 * core);
          c += (0.35 * uC + 0.65) * (core * (0.9 + 1.5 * uPush) + spark * 1.1 * flash);
          gl_FragColor = vec4(c * smoothstep(1.0, 0.9, d) + uC * 2.5 * smoothstep(0.86, 0.95, d) * smoothstep(1.0, 0.97, d), 1.0);
        }`,
    });
    const disc = this.add(new CylinderGeometry(1, 1, 0.002, 96), fire, false, e);
    disc.scale.set(r * 0.98, 1, r * 0.98);
    disc.rotation.x = Math.PI / 2;
    disc.position.z = -0.012;
    const rng = makeRng(derive(0, seed));
    const bolts = Array.from({ length: CRACKLE.bolts }, (_, i) => {
      const a = rng.range(0, TAU);
      const b = a + rng.range(1.2, 3);
      const on = (t: number, far: number, d: number): P3 => [
        r * far * Math.cos(t),
        r * far * Math.sin(t),
        d,
      ];
      // Every third one leaps across the fire. The rest run along the ring, some of them out into the trail.
      const [from, to] =
        i % 3 === 0
          ? [on(a, 0.9, 0.01), on(a + Math.PI, 0.9, 0.02)]
          : [on(a, 1.14, 0.02), on(b, 1.16, 0.03 + r * rng.range(0, 1.6))];
      return bolt(from, to, `${seed}${i}`, 0.22, CRACKLE.thick);
    });
    const light = crackle(bolts, c.power, this.drive, CRACKLE.share, true);
    e.add(light);
    e.add(trail(r, c.power, seed, this.drive));
  }

  /** Lightning that leaps now and then from one place to another, as between the two engines. */
  arc(from: P3, to: P3, color: string, seed: string, share = CRACKLE.leap) {
    const bolts = Array.from({ length: CRACKLE.bolts }, (_, i) =>
      bolt(from, to, `${seed}-arc${i}`, 0.2, CRACKLE.thick),
    );
    this.ship.add(crackle(bolts, color, this.drive, share, false));
  }

  /** The Dyson sphere, made small: a captive star in a cage of gold, with a swarm of mirrors that drink its light. */
  star(p: P3, r: number, cage: Material, tiles: Material, share: (n: Vector3) => boolean) {
    const g = new Group();
    g.position.set(...p);
    this.ship.add(g);
    const sun = new ShaderMaterial({
      vertexShader:
        'varying vec3 vP; varying float vF; void main() { vP = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); vF = max(0.0, dot(normalize(normalMatrix * normal), -normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 vP; varying float vF;
        float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main() {
          vec3 q = vP * 7.0; float s = 0.0, a = 0.5;
          vec3 w = vec3(n(q), n(q + 7.0), n(q + 13.0)) * 1.8;
          for (int i = 0; i < 5; i++) { s += a * n(q + w); q = q * 2.1; a *= 0.5; }
          float hot = smoothstep(0.32, 0.62, s); float lane = smoothstep(0.0, 0.07, abs(n(vP * 11.0 + w) - 0.5));
          vec3 c = mix(vec3(1.5, 0.22, 0.02), vec3(5.0, 2.7, 0.9), hot * (0.35 + 0.65 * lane));
          gl_FragColor = vec4(c * (0.55 + 0.6 * vF), 1.0);
        }`,
    });
    this.add(new SphereGeometry(r * 0.56, 64, 48), sun, false, g);
    const light = new PointLight('#ffb765', 1.1, r * 9, 2);
    g.add(light);
    // The cage follows the edges of a ball of triangles.
    const ball = new IcosahedronGeometry(r, 2).getAttribute('position');
    const [a, b, seen] = [new Vector3(), new Vector3(), new Set<string>()];
    const key = (v: Vector3) =>
      v
        .toArray()
        .map((k) => Math.round((k / r) * 1000))
        .join();
    for (let i = 0; i < ball.count; i++) {
      a.fromBufferAttribute(ball, i);
      b.fromBufferAttribute(ball, i % 3 === 2 ? i - 2 : i + 1);
      const id = [key(a), key(b)].sort().join('|');
      if (seen.has(id)) continue;
      seen.add(id);
      const rod = this.add(
        new CylinderGeometry(r * 0.014, r * 0.014, a.distanceTo(b), 6),
        cage,
        true,
        g,
      );
      rod.position.copy(a).add(b).multiplyScalar(0.5);
      rod.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
    // Six-sided mirrors over a part of it.
    const many = 150;
    for (let i = 0; i < many; i++) {
      const y = 1 - (2 * (i + 0.5)) / many;
      const t = i * 2.399963;
      const w = Math.sqrt(1 - y * y);
      const n = new Vector3(w * Math.cos(t), y, w * Math.sin(t));
      if (!share(n)) continue;
      const tile = this.add(new CylinderGeometry(r * 0.17, r * 0.155, r * 0.03, 6), tiles, true, g);
      tile.position.copy(n).multiplyScalar(r * 1.1);
      tile.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), n);
    }
    return g;
  }
}

const NOSE = {
  /** Half its width as an angle from the cabin, where it begins from there to the rim, and how far it stands out. */
  ...{ wide: 0.42, from: 0.62, lift: 0.006 },
  color: '#ffb054',
  thick: 0.013,
  /** Half as wide, so far back at the ends, and how far ahead of the cabin's middle each has its tip. */
  ...{ half: 0.32, back: 0.24 },
  chevrons: [
    { ahead: 0.5, k: 2.6 },
    { ahead: 0.24, k: 1.9 },
    { ahead: -0.02, k: 1.3 },
  ],
};

const CRACKLE = {
  /** So many threads are made for each place, and this share of them shines at a time. */
  bolts: 9,
  share: 0.32,
  leap: 0.16,
  thick: 0.0034,
  /** New lightning so many times a second. */
  rate: 13,
};

/** One thread of lightning that wanders from one place to another. */
function bolt(from: P3, to: P3, seed: string, wild: number, thick: number): BufferGeometry {
  const rng = makeRng(derive(0, seed));
  let line = [new Vector3(...from), new Vector3(...to)];
  let size = line[0]!.distanceTo(line[1]!) * wild;
  for (let k = 0; k < 5; k++) {
    line = line.flatMap((p, i) => {
      const q = line[i + 1];
      if (!q) return [p];
      const off = new Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
      return [p, p.clone().lerp(q, 0.5).addScaledVector(off, size)];
    });
    size *= 0.52;
  }
  return new TubeGeometry(new CatmullRomCurve3(line, false, 'catmullrom', 0.05), 72, thick, 5);
}

/** The same numbers for every corner of a shape. */
function mark(g: BufferGeometry, name: string, ...values: number[]): BufferGeometry {
  const { count } = g.getAttribute('position');
  const all = Array.from({ length: count }, () => values).flat();
  return g.setAttribute(name, new Float32BufferAttribute(all, values.length));
}

/** Threads of lightning, of which some shine for a moment, then others. With `turns` each comes back at another angle. */
function crackle(
  bolts: BufferGeometry[],
  color: string,
  drive: Drive,
  share: number,
  turns: boolean,
): Mesh {
  const tint = new Color(color).lerp(new Color('#ffffff'), 0.55).multiplyScalar(7);
  const material = new ShaderMaterial({
    ...{ transparent: true, depthWrite: false, blending: AdditiveBlending },
    uniforms: {
      ...drive,
      ...{ uC: { value: tint }, uShare: { value: share }, uTurns: { value: turns ? TAU : 0 } },
    },
    vertexShader: `attribute float aBolt; uniform float uTime; uniform float uPush; uniform float uShare; uniform float uTurns;
      varying float vK; ${CHANCE}
      void main() {
        float beat = uTime * ${CRACKLE.rate.toFixed(1)} * (0.8 + 0.4 * h1(aBolt)) + aBolt * 0.37;
        float now = floor(beat) + aBolt * 31.0;
        float a = uTurns * h1(now + 0.3);
        vec3 p = position;
        p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
        vK = step(h1(now), uShare * (1.0 + 0.5 * uPush)) * (1.0 - 0.75 * fract(beat)) * (0.5 + h1(now + 0.7));
        gl_Position = vK > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader:
      'uniform vec3 uC; varying float vK; void main() { gl_FragColor = vec4(uC * vK, 1.0); }',
  });
  const all = bolts.map((g, i) => mark(g, 'aBolt', i + 1));
  const mesh = new Mesh(mergeGeometries(all), material);
  return ownDraw(mesh);
}

/** A thing whose shader needs the axes it was made in, so that it is not joined to others. */
function ownDraw(mesh: Mesh): Mesh {
  mesh.userData.isApart = true;
  mesh.renderOrder = 6;
  return mesh;
}

/** What pushes the ship: a thin core of light, threads that wind round it, and ripples of space. */
function trail(r: number, color: string, seed: string, drive: Drive): Group {
  const all = new Group();
  /** `aKind` is how bright a part is, how fine its beads are, and where in the row it stands. Adrift it is short and faint. */
  const add = (parts: BufferGeometry[], move: string, frag: string) =>
    all.add(
      ownDraw(
        new Mesh(
          mergeGeometries(parts),
          new ShaderMaterial({
            ...{
              transparent: true,
              depthWrite: false,
              side: DoubleSide,
              blending: AdditiveBlending,
            },
            uniforms: { ...drive, uC: { value: new Color(color) } },
            vertexShader: `attribute vec3 aKind; uniform float uTime; uniform float uPush; varying vec2 vUv; varying float vF; varying vec3 vKind;
              void main() { vUv = uv; vKind = aKind; vec3 q = position; ${move}
                vec4 p = modelViewMatrix * vec4(q, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }`,
            fragmentShader: `uniform vec3 uC; uniform float uTime; uniform float uPush; varying vec2 vUv; varying float vF; varying vec3 vKind;
              ${CHANCE}
              void main() { float idle = mix(0.4, 1.0, uPush); float f = clamp(vF, 0.0, 1.0); vec2 at = clamp(vUv, 0.0, 1.0); ${frag} }`,
          }),
        ),
      ),
    );
  const shorter = 'q.z *= mix(0.32, 1.0, uPush);';
  const cones = [
    [0.9, 0.7, 0.1],
    [0.3, 2.4, 0.62],
  ].map(([wide, long, k]) =>
    // The wide end of the cone is at the engine, where v is 1.
    mark(
      new CylinderGeometry(r * wide!, r * 0.1, long, 48, 1, true)
        .rotateX(-Math.PI / 2)
        .translate(0, 0, long! / 2),
      'aKind',
      k!,
      0,
      0,
    ),
  );
  add(
    cones,
    shorter,
    `float t = at.y; float beat = 0.8 + 0.4 * h1(floor(uTime * 23.0)) * step(0.01, uTime);
     float a = pow(f, 2.5) * pow(t, 2.2) * vKind.x * idle * beat;
     gl_FragColor = vec4(mix(uC * uC, vec3(1.0), 0.75 * t * t * f) * 2.6 * a, 1.0);`,
  );
  const rng = makeRng(derive(0, `${seed}-trail`));
  const threads = Array.from({ length: 16 }, () => {
    const [at, turns, wide] = [rng.range(0, TAU), rng.range(0.5, 1.5), rng.range(0.5, 1.05)];
    const long = rng.range(1.2, 3.2);
    const points = Array.from({ length: 60 }, (_, j) => {
      const t = j / 59;
      const w = r * wide * (1 - 0.75 * t) * (1 + 0.12 * Math.sin(t * 21 + at));
      const a = at + t * turns * TAU;
      return new Vector3(w * Math.cos(a), w * Math.sin(a), 0.01 + t * long);
    });
    const tube = new TubeGeometry(new CatmullRomCurve3(points), 64, rng.range(0.0026, 0.0052), 5);
    return mark(tube, 'aKind', rng.range(0.25, 0.9), rng.range(20, 60), 0);
  });
  add(
    threads,
    `${shorter} float s = uTime * 5.0; q.xy = mat2(cos(s), sin(s), -sin(s), cos(s)) * q.xy;`,
    `float t = at.x; float a = f * pow(1.0 - t, 1.6) * (0.55 + 0.45 * sin(t * vKind.y - uTime * 40.0)) * vKind.x * idle;
     gl_FragColor = vec4(mix(uC, vec3(0.6, 0.2, 1.0), t) * 4.5 * a, 1.0);`,
  );
  const ripples = Array.from({ length: 5 }, (_, i) =>
    mark(new TorusGeometry(r, 0.006, 10, 96), 'aKind', 0.5, 0, i / 5),
  );
  add(
    ripples,
    // They run out from the engine, one behind the other.
    'float t = fract(aKind.z + uTime * 0.9); vKind.z = t; q.xy *= 1.0 + 1.1 * t; q.z += 0.16 + mix(0.5, 1.35, uPush) * t;',
    'gl_FragColor = vec4(uC * pow(1.0 - f, 1.5) * vKind.x * pow(clamp(1.0 - vKind.z, 0.0, 1.0), 2.2) * idle, 1.0);',
  );
  return all;
}
