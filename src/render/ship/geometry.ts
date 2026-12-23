import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** Ship-local axes: +Y up through the dome, -Z forward, +X right. The rim has radius 1. */

/** Values of the `aMat` attribute, matched by `glsl/hull.frag.glsl`. */
export const Mat = {
  Hull: 0,
  Bulb: 1,
  Engine: 2,
  Skin: 3,
  Eye: 4,
  Floor: 5,
  Cutlery: 6,
  Antenna: 7,
} as const;

type P2 = readonly [number, number];
type P3 = readonly [number, number, number];

const TUNING = {
  hullSegments: 60,
  outlineSegments: 44,
  domeSegments: 60,
  domeRings: 10,
  domeRadius: 0.5,
  domeHeight: 0.52,
  domeBase: 0.25,
  bulbs: 12,
  bulbRadius: 0.058,
  bulbOrbit: 0.905,
  bulbHeight: 0.105,
  floorHeight: 0.2,
  nozzleX: 0.34,
  nozzleY: 0.0,
  nozzleStart: 0.8,
  nozzleEnd: 1.1,
};

/** Each run is smooth inside and creased against its neighbours. Points are (radius, height), bottom to top. */
const HULL_RUNS: readonly (readonly P2[])[] = [
  [
    [0.27, -0.25],
    [0.31, -0.29],
    [0.37, -0.27],
    [0.41, -0.215],
  ],
  [
    [0.41, -0.215],
    [0.6, -0.185],
    [0.8, -0.115],
    [0.95, -0.03],
  ],
  [
    [0.95, -0.03],
    [1.0, 0.005],
    [1.0, 0.045],
    [0.955, 0.075],
  ],
  [
    [0.955, 0.075],
    [0.85, 0.105],
    [0.7, 0.155],
    [0.58, 0.205],
  ],
  [
    [0.58, 0.205],
    [0.565, 0.255],
    [0.53, 0.28],
    [0.49, 0.265],
    [0.47, 0.2],
  ],
];

const OUTLINE_PROFILE: readonly P2[] = [
  [0, -0.29],
  [0.37, -0.27],
  [0.8, -0.115],
  [1.0, 0.005],
  [0.955, 0.075],
  [0.58, 0.205],
  [0.53, 0.28],
];

/** Collects triangles with every attribute the hull shader reads. */
class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private mat: number[] = [];
  private alien: number[] = [];
  private local: number[] = [];
  private index: number[] = [];

  vertex(p: P3, n: P3, mat: number, alien = -1, local: P3 = [0, 0, 0]): number {
    this.pos.push(...p);
    this.nor.push(...n);
    this.mat.push(mat);
    this.alien.push(alien);
    this.local.push(...local);
    return this.mat.length - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const attr = (v: number[], size: number) => new BufferAttribute(new Float32Array(v), size);
    g.setAttribute('position', attr(this.pos, 3));
    g.setAttribute('normal', attr(this.nor, 3));
    g.setAttribute('aMat', attr(this.mat, 1));
    g.setAttribute('aAlien', attr(this.alien, 1));
    g.setAttribute('aLocal', attr(this.local, 3));
    g.setIndex(this.index);
    return g;
  }
}

/** Revolves a smooth profile around +Y. Points run counter-clockwise seen from outside (bottom to top). */
function lathe(b: MeshBuilder, profile: readonly P2[], segments: number, mat: number): void {
  const normals = profile.map((_, i): P2 => {
    const [r0, y0] = profile[Math.max(i - 1, 0)]!;
    const [r1, y1] = profile[Math.min(i + 1, profile.length - 1)]!;
    const len = Math.hypot(r1 - r0, y1 - y0) || 1;
    return [(y1 - y0) / len, -(r1 - r0) / len];
  });
  const rows = profile.map(([r, y], i) => {
    const [nr, ny] = normals[i]!;
    return Array.from({ length: segments + 1 }, (_, s) => {
      const a = (s / segments) * Math.PI * 2;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      return b.vertex([r * sin, y, r * cos], [nr * sin, ny, nr * cos], mat);
    });
  });
  for (let i = 0; i + 1 < rows.length; i++) {
    const lo = rows[i]!;
    const hi = rows[i + 1]!;
    for (let s = 0; s < segments; s++) {
      if (profile[i]![0] > 0) b.tri(lo[s]!, lo[s + 1]!, hi[s + 1]!);
      if (profile[i + 1]![0] > 0) b.tri(lo[s]!, hi[s + 1]!, hi[s]!);
    }
  }
}

/** Flat disc. `aLocal.x` runs from 0 at the centre to 1 at the edge. */
function disc(
  b: MeshBuilder,
  centre: Vector3,
  normal: Vector3,
  radius: number,
  segments: number,
  mat: number,
): void {
  const u = new Vector3(0, 1, 0);
  if (Math.abs(normal.y) > 0.9) u.set(0, 0, 1);
  const right = new Vector3().crossVectors(u, normal).normalize();
  const up = new Vector3().crossVectors(normal, right);
  const n = normal.toArray() as [number, number, number];
  const mid = b.vertex(centre.toArray() as [number, number, number], n, mat);
  const p = new Vector3();
  const ring = Array.from({ length: segments }, (_, s) => {
    const a = (s / segments) * Math.PI * 2;
    p.copy(centre)
      .addScaledVector(right, Math.cos(a) * radius)
      .addScaledVector(up, Math.sin(a) * radius);
    return b.vertex(p.toArray() as [number, number, number], n, mat, -1, [1, 0, 0]);
  });
  for (let s = 0; s < segments; s++) b.tri(mid, ring[s]!, ring[(s + 1) % segments]!);
}

/** Ellipsoid with an optional pear shape. `aLocal` is the unit direction from its centre. */
function blob(
  b: MeshBuilder,
  centre: P3,
  radii: P3,
  rings: number,
  segments: number,
  mat: number,
  alien = -1,
  opts: { pear?: number; local?: P3; topOnly?: boolean } = {},
): void {
  const { pear = 0, local, topOnly = false } = opts;
  const rows: number[][] = [];
  for (let i = 0; i <= rings; i++) {
    const phi = (i / rings) * (topOnly ? Math.PI / 2 : Math.PI);
    const row: number[] = [];
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const d: P3 = [Math.sin(phi) * Math.sin(a), Math.cos(phi), Math.sin(phi) * Math.cos(a)];
      const swell = 1 - pear * d[1];
      const p: P3 = [
        centre[0] + d[0] * radii[0] * swell,
        centre[1] + d[1] * radii[1],
        centre[2] + d[2] * radii[2] * swell,
      ];
      const n = new Vector3(d[0] / radii[0], d[1] / radii[1] + pear * 2, d[2] / radii[2]);
      n.normalize();
      row.push(b.vertex(p, [n.x, n.y, n.z], mat, alien, local ?? d));
    }
    rows.push(row);
  }
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < segments; s++) {
      const [a, c] = [rows[i]![s]!, rows[i]![s + 1]!];
      const [d, e] = [rows[i + 1]![s]!, rows[i + 1]![s + 1]!];
      if (i > 0) b.tri(a, d, c);
      if (topOnly || i < rings - 1) b.tri(c, d, e);
    }
  }
}

/** Open tapered tube between two points. */
function tube(
  b: MeshBuilder,
  from: P3,
  to: P3,
  r0: number,
  r1: number,
  segments: number,
  mat: number,
  alien = -1,
): void {
  const a = new Vector3(...from);
  const c = new Vector3(...to);
  const axis = new Vector3().subVectors(c, a).normalize();
  const ref = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const u = new Vector3().crossVectors(ref, axis).normalize();
  const w = new Vector3().crossVectors(axis, u);
  const ring = (p: Vector3, r: number) =>
    Array.from({ length: segments }, (_, s) => {
      const t = (s / segments) * Math.PI * 2;
      const n = new Vector3().addScaledVector(u, Math.cos(t)).addScaledVector(w, Math.sin(t));
      return b.vertex(
        [p.x + n.x * r, p.y + n.y * r, p.z + n.z * r],
        [n.x, n.y, n.z],
        mat,
        alien,
        [0, -0.5, 0.8],
      );
    });
  const lo = ring(a, r0);
  const hi = ring(c, r1);
  for (let s = 0; s < segments; s++) {
    const t = (s + 1) % segments;
    b.tri(lo[s]!, lo[t]!, hi[t]!);
    b.tri(lo[s]!, hi[t]!, hi[s]!);
  }
}

/** Aliens are modelled facing -Z with their seat at the origin; the shader turns and seats them. */
export const ALIEN_SEATS: readonly P3[] = [
  [0, TUNING.floorHeight, -0.21],
  [-0.215, TUNING.floorHeight, 0.1],
  [0.22, TUNING.floorHeight, 0.12],
];

function aliens(b: MeshBuilder): void {
  const back: P3 = [0, 0.3, 0.9];
  // 0: the pilot. Round, two eyes, two bobbly antennae.
  blob(b, [0, 0.13, 0], [0.135, 0.15, 0.125], 11, 18, Mat.Skin, 0, { pear: 0.12 });
  for (const s of [-1, 1]) {
    blob(b, [s * 0.056, 0.205, -0.088], [0.05, 0.056, 0.045], 6, 10, Mat.Eye, 0);
    tube(b, [s * 0.05, 0.26, 0], [s * 0.095, 0.355, 0.01], 0.011, 0.008, 4, Mat.Skin, 0);
    blob(b, [s * 0.098, 0.37, 0.01], [0.024, 0.024, 0.024], 4, 6, Mat.Antenna, 0);
  }
  // 1: the hungry one. Wide, eyes on stalks, mouth open, fork and knife held high.
  blob(b, [0, 0.125, 0], [0.16, 0.14, 0.14], 11, 18, Mat.Skin, 1, { pear: 0.18 });
  for (const s of [-1, 1]) {
    tube(b, [s * 0.05, 0.22, -0.02], [s * 0.066, 0.3, -0.03], 0.022, 0.02, 5, Mat.Skin, 1);
    blob(b, [s * 0.068, 0.32, -0.035], [0.05, 0.052, 0.048], 6, 10, Mat.Eye, 1);
    blob(b, [s * 0.17, 0.12, -0.075], [0.03, 0.03, 0.03], 4, 6, Mat.Skin, 1, { local: back });
  }
  tube(b, [-0.172, 0.09, -0.09], [-0.185, 0.24, -0.09], 0.009, 0.009, 4, Mat.Cutlery, 1);
  tube(b, [-0.215, 0.24, -0.09], [-0.155, 0.24, -0.09], 0.01, 0.01, 4, Mat.Cutlery, 1);
  for (const s of [-1, 0, 1]) {
    const x = -0.185 + s * 0.026;
    tube(b, [x, 0.24, -0.09], [x, 0.305, -0.09], 0.008, 0.005, 3, Mat.Cutlery, 1);
  }
  tube(b, [0.172, 0.09, -0.09], [0.18, 0.18, -0.09], 0.009, 0.009, 4, Mat.Cutlery, 1);
  tube(b, [0.18, 0.18, -0.09], [0.186, 0.3, -0.09], 0.02, 0.006, 4, Mat.Cutlery, 1);
  // 2: the tall one. A single enormous eye and one antenna.
  blob(b, [0, 0.165, 0], [0.105, 0.185, 0.1], 11, 16, Mat.Skin, 2, { pear: 0.14 });
  blob(b, [0, 0.245, -0.062], [0.074, 0.076, 0.06], 8, 12, Mat.Eye, 2);
  tube(b, [0, 0.34, 0.01], [0.02, 0.4, 0.02], 0.012, 0.008, 4, Mat.Skin, 2);
  blob(b, [0.022, 0.415, 0.02], [0.022, 0.022, 0.022], 4, 6, Mat.Antenna, 2);
}

export function buildHullGeometry(): BufferGeometry {
  const T = TUNING;
  const b = new MeshBuilder();
  for (const run of HULL_RUNS) lathe(b, run, T.hullSegments, Mat.Hull);
  disc(b, new Vector3(0, -0.25, 0), new Vector3(0, -1, 0), 0.275, 24, Mat.Engine);
  disc(b, new Vector3(0, T.floorHeight, 0), new Vector3(0, 1, 0), 0.475, 24, Mat.Floor);
  for (let i = 0; i < T.bulbs; i++) {
    const turn = (i + 0.5) / T.bulbs;
    const a = turn * Math.PI * 2;
    const at: P3 = [Math.sin(a) * T.bulbOrbit, T.bulbHeight - 0.018, -Math.cos(a) * T.bulbOrbit];
    const r = T.bulbRadius;
    blob(b, at, [r, r, r], 3, 8, Mat.Bulb, -1, { local: [turn, 0, 0], topOnly: true });
  }
  for (const s of [-1, 1]) {
    const x = s * T.nozzleX;
    const at = (z: number): P3 => [x, T.nozzleY, z];
    tube(b, at(T.nozzleStart), at(T.nozzleEnd), 0.085, 0.125, 12, Mat.Hull);
    tube(b, at(T.nozzleEnd), at(T.nozzleEnd - 0.03), 0.125, 0.1, 12, Mat.Hull);
    const plate = new Vector3(x, T.nozzleY, T.nozzleEnd - 0.03);
    disc(b, plate, new Vector3(0, 0, 1), 0.102, 12, Mat.Engine);
  }
  aliens(b);
  return b.build();
}

function domeProfile(rings: number): P2[] {
  return Array.from({ length: rings + 1 }, (_, i): P2 => {
    const a = (i / rings) * (Math.PI / 2);
    const r = i === rings ? 0 : Math.cos(a) * TUNING.domeRadius;
    return [r, TUNING.domeBase + Math.sin(a) * TUNING.domeHeight];
  });
}

export function buildDomeGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  lathe(b, domeProfile(TUNING.domeRings), TUNING.domeSegments, 0);
  return b.build();
}

/** Low-poly shell whose back faces are pushed outwards to draw the dark contour. `aMat` is 1 on the dome. */
export function buildOutlineGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  lathe(b, OUTLINE_PROFILE, TUNING.outlineSegments, 0);
  lathe(b, domeProfile(TUNING.domeRings), TUNING.domeSegments, 1);
  for (const s of [-1, 1]) {
    const x = s * TUNING.nozzleX;
    const y = TUNING.nozzleY;
    tube(b, [x, y, TUNING.nozzleStart], [x, y, TUNING.nozzleEnd], 0.085, 0.125, 8, 0);
  }
  return b.build();
}

/** Exhaust openings: middle of the rear rim, then the left and right nozzle. */
export const NOZZLES: readonly P3[] = [
  [0, -0.02, 0.86],
  [-TUNING.nozzleX, TUNING.nozzleY, TUNING.nozzleEnd],
  [TUNING.nozzleX, TUNING.nozzleY, TUNING.nozzleEnd],
];

export function buildTrailGeometry(points: number, ribbons: number): BufferGeometry {
  const data: number[] = [];
  const index: number[] = [];
  for (let r = 0; r < ribbons; r++) {
    for (let i = 0; i < points; i++) {
      const v = data.length / 3;
      data.push(i, -1, r, i, 1, r);
      if (i + 1 < points) index.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('aRibbon', new BufferAttribute(new Float32Array(data), 3));
  g.setIndex(index);
  return g;
}
