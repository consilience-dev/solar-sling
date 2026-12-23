import {
  BufferGeometry,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
} from 'three';
import { derive, makeRng } from '@/core/prng';

const TUNING = {
  ribbonSegments: 72,
  /** Opposite lines share a reach, so the cage is symmetric about the axis: 10 to 14 lines. */
  linePairs: { min: 5, max: 7 },
  /** How far the lines reach at their widest, in star radii. Must stay inside the spin zone. */
  reach: { inner: 2.6, outer: 9, jitter: 0.08 },
  azimuthJitter: 0.2,
  arcs: 16,
  arcReach: [3, 8] as const,
  coneSides: 28,
  /** Fine enough that relativistic aberration can bend a beam. */
  coneSegments: 24,
};

const TAU = 2 * Math.PI;

export function fieldLineCount(seed: number): number {
  return 2 * makeRng(derive(seed, 'field-count')).int(TUNING.linePairs.min, TUNING.linePairs.max);
}

/** One ribbon, instanced once per field line and, for a magnetar, once per arc. */
export function createFieldGeometry(seed: number, magnetar: boolean): InstancedBufferGeometry {
  const n = TUNING.ribbonSegments;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    position.push(i / n, -1, 0, i / n, 1, 0);
    if (i < n) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  const rng = makeRng(derive(seed, 'field-lines'));
  const count = fieldLineCount(seed);
  const lines: number[] = [];
  const turn = rng.range(0, TAU);
  const { inner, outer, jitter: spread } = TUNING.reach;
  // Nested shells in random order around the axis.
  const shells = Array.from({ length: count / 2 }, (_, i) => i);
  rng.shuffle(shells);
  for (let i = 0; i < count / 2; i++) {
    const reach =
      inner * (outer / inner) ** (shells[i]! / (count / 2 - 1)) * rng.range(1 - spread, 1);
    const jitter = rng.range(-TUNING.azimuthJitter, TUNING.azimuthJitter);
    const azimuth = turn + ((i + jitter) * TAU) / count;
    lines.push(reach, azimuth, rng.float(), 0, reach, azimuth + Math.PI, rng.float(), 0);
  }
  if (magnetar) {
    for (let i = 0; i < TUNING.arcs; i++)
      lines.push(rng.range(...TUNING.arcReach), rng.range(0, TAU), rng.float(), 1);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aLine', new InstancedBufferAttribute(new Float32Array(lines), 4));
  geometry.setIndex(index);
  geometry.instanceCount = lines.length / 4;
  return geometry;
}

/** Two closed cones from the origin along +z and -z, length 1 and slope 1. */
export function createBeamGeometry(): BufferGeometry {
  const { coneSides: sides, coneSegments: rows } = TUNING;
  const position: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  // The polygon must contain the round cone.
  const grow = 1 / Math.cos(Math.PI / sides);
  for (const s of [1, -1]) {
    const base = position.length / 3;
    for (let row = 0; row <= rows; row++) {
      const z = (row / rows) ** 1.5;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * TAU;
        // The second cone is the first one turned about x, which keeps its faces pointing out.
        position.push(z * grow * Math.cos(a), s * z * grow * Math.sin(a), s * z);
        side.push(s);
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < sides; i++) {
        const a = base + row * sides + i;
        const b = base + row * sides + ((i + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const cap = position.length / 3;
    position.push(0, 0, s);
    side.push(s);
    const rim = base + rows * sides;
    for (let i = 0; i < sides; i++) index.push(cap, rim + i, rim + ((i + 1) % sides));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aSide', new Float32BufferAttribute(side, 1));
  geometry.setIndex(index);
  return geometry;
}
