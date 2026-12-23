import { BufferAttribute, type BufferGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';

/** Triangles per edge of the icosahedron, minus one. */
export const DETAIL = { fragment: 1, field: 2, body: 9 } as const;
export const SHAPES = 3;

const TUNING = {
  bumps: 5,
  bumpHeight: 0.2,
  bumpWidth: 0.75,
  /** Flat chops give the chunky silhouette. Distance of each cut from the centre. */
  cuts: 9,
  cutNear: 0.7,
  cutFar: 0.92,
  wear: 0.09,
  craters: 14,
  craterMin: 0.16,
  craterMax: 0.5,
  craterDepth: 0.5,
  craterLip: 0.03,
  squash: [
    [1, 0.84, 0.76],
    [0.74, 1, 0.82],
    [0.94, 0.88, 1],
  ],
};

/** Distance from the centre to the surface of one rock, for unit directions. */
function rockSurface(seed: number, shape: number): (dir: Vector3) => number {
  const rng = makeRng(derive(seed, 'rock-shape', shape));
  const T = TUNING;
  const direction = () => new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
  const bumps = Array.from({ length: T.bumps }, () => ({
    at: direction(),
    height: rng.range(-0.4, 1) * T.bumpHeight,
  }));
  const cuts = Array.from({ length: T.cuts }, () => ({
    at: direction(),
    distance: rng.range(T.cutNear, T.cutFar),
  }));
  const craters = Array.from({ length: T.craters }, () => ({
    at: direction(),
    // Many small craters, few big ones.
    size: T.craterMin + (T.craterMax - T.craterMin) * rng.float() ** 2,
  }));
  return (dir) => {
    let r = 1;
    for (const b of bumps) {
      const away = 1 - dir.dot(b.at);
      r += b.height * Math.exp(-(away * away) / (T.bumpWidth * T.bumpWidth));
    }
    for (const c of cuts) {
      const d = dir.dot(c.at);
      if (d <= 0.05) continue;
      // Smooth minimum: worn edges, and no staircase where a cut crosses the triangles.
      const flat = c.distance / d;
      const h = Math.max(T.wear - Math.abs(r - flat), 0) / T.wear;
      r = Math.min(r, flat) - (h * h * T.wear) / 4;
    }
    for (const c of craters) {
      const a = Math.acos(Math.min(Math.max(dir.dot(c.at), -1), 1)) / c.size;
      if (a < 1) r -= T.craterDepth * c.size * (1 - a * a);
      r += T.craterLip * Math.exp(-((a - 1.05) ** 2) / 0.03);
    }
    return r;
  };
}

/**
 * One icosahedron holding three rocks: `position`, `aShape1` and `aShape2`, with normals. The shader picks one per instance,
 * so a mixed field is still one draw call. Every shape touches radius 1 and never passes it.
 */
export function buildRockGeometry(seed: number, detail: number): BufferGeometry {
  const ico = new IcosahedronGeometry(1, detail);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const geometry = mergeVertices(ico);
  ico.dispose();
  const sphere = geometry.getAttribute('position');
  const dir = new Vector3();
  const shapes: ReturnType<BufferGeometry['getAttribute']>[][] = [];
  for (let shape = 0; shape < SHAPES; shape++) {
    const surface = rockSurface(seed, shape);
    const out = new Float32Array(sphere.count * 3);
    let longest = 0;
    for (let i = 0; i < sphere.count; i++) {
      dir.fromBufferAttribute(sphere, i).normalize();
      dir
        .multiplyScalar(surface(dir))
        .multiply(new Vector3(...(TUNING.squash[shape] as [number, number, number])));
      longest = Math.max(longest, dir.length());
      dir.toArray(out, i * 3);
    }
    for (let i = 0; i < out.length; i++) out[i]! /= longest;
    geometry.setAttribute('position', new BufferAttribute(out, 3));
    geometry.computeVertexNormals();
    shapes.push([geometry.getAttribute('position'), geometry.getAttribute('normal')]);
    geometry.deleteAttribute('normal');
  }
  shapes.forEach(([position, normal], shape) => {
    geometry.setAttribute(shape === 0 ? 'position' : `aShape${shape}`, position!);
    geometry.setAttribute(shape === 0 ? 'normal' : `aNormal${shape}`, normal!);
  });
  return geometry;
}
