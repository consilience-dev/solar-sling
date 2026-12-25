import {
  AdditiveBlending,
  type BufferGeometry,
  CatmullRomCurve3,
  type Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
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
import { Engines, type Leap, type Mount } from '../engines';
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
  /** The light round the cabin, and of the seams if they shine. */
  power: string;
  seam?: Color;
}

export class Yard {
  readonly ship = new Group();
  private readonly mounts: Mount[] = [];
  private readonly leaps: Leap[] = [];

  /** The ship with the light of its engines, which it has in `userData.engines`. Nothing can be added after this. */
  done(): Group {
    const engines = new Engines(this.mounts, this.leaps);
    this.ship.userData.engines = engines;
    this.ship.add(engines.object);
    return this.ship;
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

  /** A small round engine: a ring of metal. What shines in it and behind it is in `../engines`. */
  engine(x: number, y: number, z: number, r: number, c: Paint, long = 0.3) {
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
    this.mounts.push({ at: [x, y, z], r });
  }

  /** Lightning that leaps now and then from one place to another, as between the two engines. */
  arc(from: P3, to: P3, share = 1) {
    this.leaps.push({ from, to, share });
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
