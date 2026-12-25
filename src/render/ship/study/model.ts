import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PointLight,
  RepeatWrapping,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';

/** A study of the ship's finish. Axes: +y up, -z forward, +x right. The rim has radius 1. */

type P2 = readonly [number, number];
export type P3 = [number, number, number];

export interface Finish {
  hull: MeshPhysicalMaterial;
  hull2: MeshPhysicalMaterial;
  accent: MeshPhysicalMaterial;
  belly: MeshPhysicalMaterial;
  trim: MeshPhysicalMaterial;
  dark: MeshPhysicalMaterial;
  engine: MeshPhysicalMaterial;
  ink: string;
  /** Light between the plates, or none. */
  seam?: Color;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const along = (points: readonly P2[], x: number) => {
  let i = 1;
  while (i < points.length - 1 && points[i]![0] < x) i++;
  const [a, b] = [points[i - 1]!, points[i]!];
  const p = points[Math.max(0, i - 2)]!;
  const n = points[Math.min(points.length - 1, i + 1)]!;
  const h = b[0] - a[0];
  const t = Math.min(1, Math.max(0, (x - a[0]) / h));
  const m0 = ((b[1] - p[1]) / (b[0] - p[0] || 1)) * h;
  const m1 = ((n[1] - a[1]) / (n[0] - a[0] || 1)) * h;
  const [t2, t3] = [t * t, t * t * t];
  return (
    (2 * t3 - 3 * t2 + 1) * a[1] +
    (t3 - 2 * t2 + t) * m0 +
    (-2 * t3 + 3 * t2) * b[1] +
    (t3 - t2) * m1
  );
};
const TOP: readonly P2[] = [
  [0.5, 0.24],
  [0.6, 0.218],
  [0.74, 0.165],
  [0.88, 0.105],
  [0.97, 0.052],
  [1.0, 0.02],
];
const BOTTOM: readonly P2[] = [
  [0, -0.27],
  [0.4, -0.265],
  [0.6, -0.225],
  [0.8, -0.14],
  [0.95, -0.05],
  [1.0, -0.01],
];
/** Angle 0 is the nose, and turns toward the right wing. */
function place(r: number, a: number, y: number): P3 {
  const front = Math.max(0, Math.cos(a)) ** 5;
  const back = Math.max(0, -Math.cos(a)) ** 3;
  const m = 1 + smooth(0.55, 1, r) * (0.42 * front + 0.12 * back);
  return [r * m * Math.sin(a), y, -r * m * Math.cos(a)];
}
const top = (r: number, a: number, h = 0): P3 => place(r, a, along(TOP, r) + h);
const bottom = (r: number, a: number, h = 0): P3 => place(r, a, along(BOTTOM, r) - h);

export class Grid {
  p: number[] = [];
  uv: number[] = [];
  i: number[] = [];
  add(
    us: number[],
    vs: number[],
    at: (u: number, v: number, i: number, j: number) => P3,
    flip = false,
  ) {
    const base = this.p.length / 3;
    for (const [j, v] of vs.entries())
      for (const [i, u] of us.entries()) {
        this.p.push(...at(u, v, i, j));
        this.uv.push(u, v);
      }
    const w = us.length;
    for (let j = 0; j + 1 < vs.length; j++)
      for (let i = 0; i + 1 < w; i++) {
        const [a, b, c, d] = [
          base + j * w + i,
          base + j * w + i + 1,
          base + (j + 1) * w + i,
          base + (j + 1) * w + i + 1,
        ];
        if (flip) this.i.push(a, c, b, b, c, d);
        else this.i.push(a, b, c, b, d, c);
      }
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return g;
  }
}
export const steps = (a: number, b: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** A plate that lies on the hull, with a rounded edge that catches the light. */
export function plate(
  g: Grid,
  on: typeof top,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  o: { thick?: number; gap?: number; bevel?: number; flip?: boolean } = {},
) {
  const { thick = 0.011, gap = 0.0035, bevel = 0.006, flip = false } = o;
  const mid = (r0 + r1) / 2;
  const [ga, ba] = [gap / mid, bevel / mid];
  const edge = (lo: number, hi: number, g0: number, b: number, n: number) => [
    lo + g0,
    lo + g0,
    lo + g0 + b * 0.3,
    lo + g0 + b,
    ...steps(lo + g0 + b, hi - g0 - b, n).slice(1, -1),
    hi - g0 - b,
    hi - g0 - b * 0.3,
    hi - g0,
    hi - g0,
  ];
  const rise = (i: number, n: number) => [-1, 0.45, 0.85, 1][Math.min(i, n - 1 - i, 3)]!;
  const us = edge(a0, a1, ga, ba, Math.max(2, Math.ceil((a1 - a0) / 0.035)));
  const vs = edge(r0, r1, gap, bevel, 7);
  g.add(
    us,
    vs,
    (u, v, i, j) => on(v, u, thick * Math.min(rise(i, us.length), rise(j, vs.length))),
    flip,
  );
}

export function canvas(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
  color = true,
): CanvasTexture {
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  draw(el.getContext('2d')!);
  const t = new CanvasTexture(el);
  if (color) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}
/** Fine unevenness for roughness: soft stains and hair scratches. */
export function wear(seed: string, base: number, spread: number, scratches: number): CanvasTexture {
  const rng = makeRng(derive(0, seed));
  const t = canvas(
    1024,
    1024,
    (c) => {
      const g = (v: number, a: number) => `rgba(0,${Math.round(v * 255)},0,${a})`;
      c.fillStyle = g(base, 1);
      c.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 260; i++) {
        const [x, y, r] = [rng.range(0, 1024), rng.range(0, 1024), rng.range(20, 170)];
        const grad = c.createRadialGradient(x, y, 0, x, y, r);
        const v = base + rng.range(-spread, spread);
        grad.addColorStop(0, g(Math.max(0, v), 0.35));
        grad.addColorStop(1, g(Math.max(0, v), 0));
        c.fillStyle = grad;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      for (let i = 0; i < scratches; i++) {
        c.strokeStyle = g(Math.min(1, base + spread * 1.8), rng.range(0.1, 0.45));
        c.lineWidth = rng.range(0.4, 1.1);
        c.beginPath();
        const [x, y, a] = [rng.range(0, 1024), rng.range(0, 1024), rng.range(-0.25, 0.25)];
        const l = rng.range(20, 140);
        c.moveTo(x, y);
        c.lineTo(x + l * Math.cos(a), y + l * Math.sin(a));
        c.stroke();
      }
    },
    false,
  );
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1.3, 3);
  return t;
}

export const glow = (c: Color | string, k: number) =>
  new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), toneMapped: false });

export function crew(parent: Group) {
  const skins = ['#5fd13a', '#ff7a45', '#a06cf0'];
  const ink = new MeshPhysicalMaterial({ color: '#0a0714', roughness: 0.08, clearcoat: 1 });
  const white = new MeshPhysicalMaterial({
    color: '#fbf7f0',
    emissive: '#6a6470',
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  const ball = (to: Group, m: Material, p: P3, s: P3 | number, seg = 36) => {
    const b = new Mesh(new SphereGeometry(1, seg, seg), m);
    b.position.set(...p);
    if (typeof s === 'number') b.scale.setScalar(s);
    else b.scale.set(...s);
    b.castShadow = b.receiveShadow = true;
    to.add(b);
    return b;
  };
  const stalk = (to: Group, m: Material, a: P3, b: P3, r: number) => {
    const mid: P3 = [(a[0] + b[0]) / 2 + 0.012, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const curve = new CatmullRomCurve3([a, mid, b].map((q) => new Vector3(...q)));
    to.add(new Mesh(new TubeGeometry(curve, 12, r, 10), m));
  };
  const eye = (to: Group, p: P3, r: number, iris: string) => {
    ball(to, white, p, r);
    ball(
      to,
      new MeshPhysicalMaterial({ color: iris, roughness: 0.15, clearcoat: 1 }),
      [p[0], p[1], p[2] - r * 0.52],
      r * 0.56,
    );
    ball(to, ink, [p[0], p[1], p[2] - r * 0.78], r * 0.36);
    ball(
      to,
      glow('#ffffff', 1.6),
      [p[0] - r * 0.3, p[1] + r * 0.36, p[2] - r * 0.92],
      r * 0.13,
      12,
    );
  };
  const seats: P3[] = [
    [0, 0.215, -0.2],
    [-0.205, 0.215, 0.09],
    [0.21, 0.215, 0.11],
  ];
  // The two passengers look back at the camera, and the pilot looks ahead but half turns.
  const turn = [Math.PI + 0.5, Math.PI - 0.25, Math.PI + 0.25];
  skins.forEach((color, k) => {
    const g = new Group();
    g.position.set(...seats[k]!);
    g.rotation.y = turn[k]!;
    const seat = new MeshPhysicalMaterial({
      color: '#5b1420',
      roughness: 0.45,
      clearcoat: 0.4,
      clearcoatRoughness: 0.3,
    });
    ball(g, seat, [0, 0.005, 0], [0.165, 0.04, 0.155]);
    const skin = new MeshPhysicalMaterial({
      color,
      roughness: 0.42,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
      sheen: 0.6,
      sheenColor: new Color(color).lerp(new Color('#fff'), 0.5),
      sheenRoughness: 0.5,
      emissive: new Color(color).multiplyScalar(0.07),
    });
    if (k === 0) {
      ball(g, skin, [0, 0.13, 0], [0.13, 0.15, 0.12]);
      for (const s of [-1, 1]) {
        eye(g, [s * 0.055, 0.2, -0.085], 0.05, '#2a1a55');
        stalk(g, skin, [s * 0.05, 0.26, 0], [s * 0.095, 0.35, 0.01], 0.009);
        ball(g, skin, [s * 0.098, 0.365, 0.01], 0.022);
      }
    } else if (k === 1) {
      ball(g, skin, [0, 0.12, 0], [0.155, 0.135, 0.135]);
      ball(g, ink, [0, 0.1, -0.098], [0.068, 0.032, 0.045]);
      for (const s of [-1, 1]) {
        stalk(g, skin, [s * 0.05, 0.2, -0.02], [s * 0.066, 0.3, -0.03], 0.018);
        eye(g, [s * 0.068, 0.315, -0.035], 0.05, '#2a1a55');
      }
    } else {
      ball(g, skin, [0, 0.16, 0], [0.1, 0.185, 0.095]);
      eye(g, [0, 0.24, -0.058], 0.072, '#d8781c');
      stalk(g, skin, [0, 0.33, 0.01], [0.02, 0.39, 0.02], 0.009);
      ball(g, skin, [0.022, 0.4, 0.02], 0.02);
    }
    parent.add(g);
  });
}

export function buildStudyShip(f: Finish, thrust = 1): Group {
  const ship = new Group();
  const add = (g: BufferGeometry, m: Material, shadow = true) => {
    const mesh = new Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = shadow;
    ship.add(mesh);
    return mesh;
  };
  const TAU = Math.PI * 2;
  const seam = f.seam ? glow(f.seam, 1) : f.dark;

  // The body under the plates.
  const under = new Grid();
  const round = steps(0, TAU, 240);
  under.add(round, steps(0.5, 1, 40), (a, r) => top(r, a, -0.006));
  add(under.build(), seam);
  const below = new Grid();
  below.add(round, steps(0, 1, 60), (a, r) => bottom(r, a, -0.004), true);
  add(below.build(), f.dark);

  // Upper plates: an accent ring, a wide deck in two rows, and a lip.
  const [accent, deckA, deckB, lip] = [new Grid(), new Grid(), new Grid(), new Grid()];
  for (let i = 0; i < 6; i++) plate(accent, top, 0.6, 0.685, (i / 6) * TAU, ((i + 1) / 6) * TAU);
  const cut = 16;
  for (let i = 0; i < cut; i++) {
    const at = (k: number) => ((k - 0.5) / cut) * TAU;
    const whole = i === 0 || i === 4 || i === 12;
    const target = i % 4 === 2 ? deckB : deckA;
    if (whole) plate(target, top, 0.695, 0.945, at(i), at(i + 1));
    else {
      plate(target, top, 0.695, 0.815, at(i), at(i + 1));
      plate(i % 4 === 2 ? deckA : deckA, top, 0.815, 0.945, at(i), at(i + 0.5));
      plate(i % 4 === 1 ? deckB : deckA, top, 0.815, 0.945, at(i + 0.5), at(i + 1));
    }
  }
  add(accent.build(), f.accent);
  add(deckA.build(), f.hull);
  add(deckB.build(), f.hull2);
  for (let i = 0; i < 8; i++)
    plate(lip, bottom, 0.8, 0.95, (i / 8) * TAU, ((i + 1) / 8) * TAU, { flip: true });
  add(lip.build(), f.hull);
  const bellyPlates = new Grid();
  for (let i = 0; i < 12; i++)
    plate(bellyPlates, bottom, 0.56, 0.79, (i / 12) * TAU, ((i + 1) / 12) * TAU, { flip: true });
  for (let i = 0; i < 4; i++)
    plate(bellyPlates, bottom, 0.05, 0.46, (i / 4) * TAU, ((i + 1) / 4) * TAU, { flip: true });
  add(bellyPlates.build(), f.belly);
  const lamp = new Grid();
  lamp.add(round, [0.485, 0.535], (a, r) => bottom(r, a, 0.004), true);
  add(lamp.build(), glow('#49c8ff', 2.2), false);

  // The rim: a rounded band of metal, with the side lights let into it.
  const band = (from: number, to: number, r: number, half: number) => {
    const g = new Grid();
    g.add(
      steps(from, to, Math.max(8, Math.ceil((to - from) / 0.02))),
      steps(-Math.PI / 2, Math.PI / 2, 14),
      (a, t) => place(0.945 + r * Math.cos(t), a, 0.004 + half * Math.sin(t)),
      true,
    );
    return g.build();
  };
  add(band(0, TAU, 0.06, 0.054), f.trim);
  const side = (s: number, color: string) => {
    const [a, b] = [1.05, 1.95];
    const g = band(s > 0 ? a : TAU - b, s > 0 ? b : TAU - a, 0.0635, 0.009);
    add(g, glow(color, 3.2), false);
  };
  side(-1, '#ff1a26');
  side(1, '#19ff6e');

  // The collar and the glass.
  const collar = [
    [0.595, 0.215],
    [0.592, 0.25],
    [0.58, 0.272],
    [0.555, 0.28],
    [0.53, 0.274],
    [0.52, 0.25],
  ].map(([x, y]) => new Vector2(x, y));
  add(new LatheGeometry(collar, 160), f.trim);
  const warm = new Mesh(new TorusGeometry(0.515, 0.006, 10, 160), glow('#ffb066', 3));
  warm.rotation.x = Math.PI / 2;
  warm.position.y = 0.262;
  ship.add(warm);
  add(new CylinderGeometry(0.52, 0.5, 0.02, 80), f.dark).position.y = 0.205;
  const dash = add(new TorusGeometry(0.36, 0.035, 16, 60, 1.6), f.trim);
  dash.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - 0.8);
  dash.position.y = 0.27;
  for (const [x, z, c] of [
    [-0.14, -0.35, '#4ad8ff'],
    [0.0, -0.385, '#ffb04a'],
    [0.14, -0.35, '#4ad8ff'],
  ] as const) {
    const b = new Mesh(new SphereGeometry(0.016, 16, 12), glow(c, 3));
    b.position.set(x, 0.31, z);
    ship.add(b);
  }
  crew(ship);
  const cabin = new PointLight('#ffc890', 0.45, 1.4, 2);
  cabin.position.set(0, 0.62, 0.05);
  ship.add(cabin);
  const dome = Array.from({ length: 41 }, (_, i) => {
    const t = (i / 40) * (Math.PI / 2);
    return new Vector2(Math.max(1e-4, 0.522 * Math.cos(t)), 0.262 + 0.47 * Math.sin(t));
  });
  const glass = new MeshPhysicalMaterial({
    color: '#000000',
    roughness: 0.02,
    metalness: 0,
    transparent: true,
    blending: AdditiveBlending,
    clearcoat: 1,
    clearcoatRoughness: 0.01,
    ior: 1.7,
    specularIntensity: 1,
    envMapIntensity: 2.2,
    depthWrite: false,
  });
  const g = add(new LatheGeometry(dome, 160), glass, false);
  g.renderOrder = 5;
  // Two engines, half sunk into the deck.
  for (const s of [-1, 1]) {
    const e = new Group();
    e.position.set(s * 0.33, 0.055, 0);
    const shell = [
      [0.001, 0.52],
      [0.06, 0.55],
      [0.105, 0.63],
      [0.135, 0.76],
      [0.15, 0.92],
      [0.152, 1.06],
    ].map(([x, y]) => new Vector2(x, y));
    const bell = [
      [0.156, 1.068],
      [0.166, 1.075],
      [0.166, 1.115],
      [0.156, 1.122],
      [0.15, 1.13],
      [0.158, 1.18],
      [0.17, 1.25],
      [0.172, 1.262],
      [0.166, 1.268],
      [0.158, 1.262],
      [0.14, 1.18],
      [0.115, 1.1],
      [0.001, 1.09],
    ].map(([x, y]) => new Vector2(x, y));
    const make = (pts: Vector2[], m: Material) => {
      const mesh = new Mesh(new LatheGeometry(pts, 72), m);
      mesh.rotation.x = Math.PI / 2;
      mesh.castShadow = mesh.receiveShadow = true;
      (m as MeshPhysicalMaterial).side = DoubleSide;
      e.add(mesh);
    };
    make(shell, f.hull2.clone());
    make(bell, f.engine);
    for (const z of [0.8, 0.98]) {
      const ring = new Mesh(new TorusGeometry(z < 0.9 ? 0.14 : 0.152, 0.006, 10, 72), f.trim);
      ring.position.z = z;
      e.add(ring);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const rib = new Mesh(new CylinderGeometry(0.0045, 0.006, 0.12, 6), f.engine);
      rib.position.set(0.166 * Math.cos(a), 0.166 * Math.sin(a), 1.195);
      rib.rotation.x = Math.PI / 2;
      e.add(rib);
    }
    const heat = canvas(256, 256, (c) => {
      const grad = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#d5f1ff');
      grad.addColorStop(0.7, '#4fb4ff');
      grad.addColorStop(0.92, '#0b3fa8');
      grad.addColorStop(1, '#020812');
      c.fillStyle = grad;
      c.fillRect(0, 0, 256, 256);
      c.globalCompositeOperation = 'multiply';
      c.strokeStyle = 'rgba(20,60,130,0.75)';
      c.lineWidth = 3;
      for (const r of [44, 78, 104]) {
        c.beginPath();
        c.arc(128, 128, r, 0, TAU);
        c.stroke();
      }
    });
    const hot = new MeshBasicMaterial({
      map: heat,
      color: new Color(1, 1, 1).multiplyScalar(4.5),
      toneMapped: false,
    });
    const discMesh = new Mesh(new CylinderGeometry(0.134, 0.134, 0.002, 64), hot);
    discMesh.rotation.x = Math.PI / 2;
    discMesh.position.z = 1.17;
    e.add(discMesh);
    if (thrust > 0) {
      for (const [r, l, k] of [
        [0.135, 1.5, 0.55],
        [0.085, 1.1, 1.5],
      ] as const) {
        const m = new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          blending: AdditiveBlending,
          uniforms: { uK: { value: k } },
          vertexShader:
            'varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
          fragmentShader: `uniform float uK; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
            void main() {
              float f = abs(dot(normalize(vN), normalize(vP)));
              float t = 1.0 - vUv.y;
              float shock = 1.0 + 0.9 * pow(max(0.0, cos((1.0 - t) * 34.0)), 6.0) * smoothstep(0.25, 0.9, t);
              float a = pow(f, 2.2) * pow(t, 2.4) * shock * uK;
              gl_FragColor = vec4(mix(vec3(0.05, 0.25, 1.4), vec3(1.6, 2.6, 3.4), t * t * f) * a, 1.0);
            }`,
        });
        const flame = new Mesh(new CylinderGeometry(0.02, r, l * thrust, 64, 24, true), m);
        flame.rotation.x = Math.PI / 2;
        flame.position.z = 1.13 + (l * thrust) / 2;
        flame.renderOrder = 6;
        e.add(flame);
      }
    }
    ship.add(e);

    // Fins that lean outward, so that they frame the dome and never cover it.
    const shape = new Shape();
    shape.moveTo(0.5, 0);
    shape.bezierCurveTo(0.72, 0.03, 0.9, 0.2, 1.06, 0.46);
    shape.lineTo(1.24, 0.46);
    shape.bezierCurveTo(1.2, 0.26, 1.16, 0.12, 1.16, 0);
    shape.closePath();
    const bevel = {
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 4,
      curveSegments: 24,
    };
    const fin = new Group();
    const body = new Mesh(new ExtrudeGeometry(shape, { depth: 0.022, ...bevel }), f.accent);
    const tip = new Shape();
    tip.moveTo(1.025, 0.405);
    tip.lineTo(1.06, 0.462);
    tip.lineTo(1.24, 0.462);
    tip.lineTo(1.228, 0.405);
    tip.closePath();
    const cap = new Mesh(new ExtrudeGeometry(tip, { depth: 0.03, ...bevel }), f.trim);
    cap.position.z = -0.004;
    const strip = new Mesh(new CylinderGeometry(0.0065, 0.0065, 0.17, 10), glow('#ffc070', 5));
    strip.rotation.z = Math.PI / 2;
    strip.position.set(1.15, 0.474, 0.011);
    fin.add(body, cap, strip);
    for (const m of [body, cap]) m.castShadow = m.receiveShadow = true;
    fin.rotation.set(0, -Math.PI / 2, 0);
    const lean = new Group();
    lean.add(fin);
    lean.position.set(s * 0.55, 0.09, -0.13);
    lean.rotation.z = -s * 0.5;
    ship.add(lean);
  }

  // Headlights in the prow.
  for (const s of [-1, 1]) {
    const at = top(0.93, s * 0.2);
    const cup = add(new CylinderGeometry(0.05, 0.042, 0.09, 40), f.trim);
    cup.rotation.x = Math.PI / 2;
    cup.rotation.z = 0;
    cup.position.set(at[0], at[1] + 0.012, at[2]);
    const lens = new Mesh(new SphereGeometry(0.038, 24, 16), glow('#fff2dc', 7));
    lens.scale.z = 0.5;
    lens.position.set(at[0], at[1] + 0.012, at[2] - 0.045);
    ship.add(lens);
  }
  // Small lamps round the deck, let into metal rings.
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    if (Math.abs(Math.cos(a)) > 0.93) continue;
    const at = top(0.88, a, 0.012);
    const ring = add(new TorusGeometry(0.0165, 0.005, 10, 28), f.trim);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(...at);
    const l = new Mesh(new SphereGeometry(0.0135, 16, 12), glow('#ffb257', i % 4 === 0 ? 5 : 1.6));
    l.position.set(...at);
    ship.add(l);
  }
  // Grilles behind the dome, and handles.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI - s * 0.09;
      const at = top(0.715 + i * 0.017, a, 0.012);
      const slat = add(new CylinderGeometry(0.004, 0.004, 0.09, 8), f.engine);
      slat.rotation.z = Math.PI / 2;
      slat.position.set(...at);
    }
  }
  const mast = add(new CylinderGeometry(0.003, 0.006, 0.26, 10), f.trim);
  mast.position.set(0, 0.35, 0.66);
  const tipLamp = new Mesh(new SphereGeometry(0.011, 14, 10), glow('#ff5a4a', 6));
  tipLamp.position.set(0, 0.485, 0.66);
  ship.add(tipLamp);

  // Lettering that follows the hull.
  const decal = (
    a: number,
    r: number,
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D) => void,
  ) => {
    const map = canvas(1024, Math.round((1024 * h) / w), draw);
    const g = new Grid();
    const half = w / 2 / r;
    const us = steps(0, 1, 16);
    g.add(
      us,
      steps(0, 1, 6),
      (u, v) => top(r + h / 2 - h * v, a + half * (1 - 2 * u), 0.0128),
      true,
    );
    const m = new MeshPhysicalMaterial({
      map,
      transparent: true,
      roughness: 0.5,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: DoubleSide,
    });
    add(g.build(), m, false).receiveShadow = true;
  };
  const text = (s: string, size: number) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = f.ink;
    c.font = `italic 800 ${size}px sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(s, c.canvas.width / 2, c.canvas.height / 2);
  };
  decal(Math.PI * 0.72, 0.755, 0.2, 0.07, text('A★-07', 300));
  decal(-Math.PI * 0.72, 0.755, 0.2, 0.07, text('A★-07', 300));
  return ship;
}
