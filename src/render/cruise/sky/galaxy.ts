import { Vector2, Vector3, Vector4 } from 'three';
import type { CruiseBackdrop, RegionId } from '@/contracts';
import { makeRng } from '@/core/prng';

const TUNING = {
  lyPerUnit: 1000,
  /** Sideways angle around the galactic centre at the edge of the map, rad. Moves the centre off the nose. */
  lateralAngle: 0.2,
  /** Height above the galactic plane as a share of the distance to the centre. */
  height: 0.0035,
  /** The model has no use for the last few light-years. */
  minRadiusLy: 6,
  /**
   * Exposure of the bake: distance from the centre in ly, then the factor that brings its light
   * into display range, then the level below which the glow sinks into the dark. The eye adapts, so the sky brightens far less than the real light does.
   */
  gain: [
    [10, 0.0006, 2.4],
    [100, 0.004, 3.2],
    [600, 0.03, 4.5],
    [2500, 0.2, 2],
    [8000, 0.8, 1.8],
    [15_000, 1.7, 1],
    [27_000, 2.8, 0.55],
  ] as ReadonlyArray<readonly [ly: number, gain: number, sink: number]>,
  /** How crowded each region is with stars, 0..1. */
  crowding: {
    localArm: 0.2,
    sagittariusArm: 0.3,
    scutumArm: 0.4,
    normaArm: 0.5,
    bulge: 0.72,
    cmz: 0.88,
    nuclearCluster: 1,
    sgrA: 1,
  } satisfies Record<RegionId, number>,
  pieces: {
    clusters: [1, 3],
    clouds: [1, 2],
    clusterSize: [0.035, 0.08],
    cloudSize: [0.12, 0.24],
    /** Far larger than any real neighbour looks, because a whole spiral in the sky is worth seeing. */
    spiralSize: [0.13, 0.2],
    clusterLight: [0.7, 1.5],
    cloudLight: [0.5, 0.9],
    spiralLight: [0.55, 0.8],
    /** Least angle between two pieces, rad. */
    apart: 0.45,
    tries: 40,
  },
} as const;

/** Set pieces painted into the sky of one leg. The shader has this many slots. */
export const MAX_PIECES = 6;
export const PIECE_KIND = { none: 0, cluster: 1, cloud: 2, spiral: 3 } as const;

export interface SkyPiece {
  kind: (typeof PIECE_KIND)[keyof typeof PIECE_KIND];
  /** Unit direction in world axes. */
  direction: Vector3;
  /** Angular radius, rad. */
  size: number;
  seed: number;
  tilt: number;
  strength: number;
}

/** Where the ship is, from the galactic centre, in thousands of ly. World axes: the centre is toward -z. */
export function galacticPosition(radiusLy: number, lateral: number, out = new Vector3()): Vector3 {
  const R = Math.max(radiusLy, TUNING.minRadiusLy) / TUNING.lyPerUnit;
  const angle = lateral * TUNING.lateralAngle;
  return out.set(R * Math.sin(angle), R * TUNING.height, R * Math.cos(angle));
}

/** Exposure of the bake at a distance from the centre, and the level below which its glow sinks into the dark. */
export function skyGain(radiusLy: number, out = new Vector2()): Vector2 {
  const table = TUNING.gain;
  const ly = Math.min(table[table.length - 1]![0], Math.max(table[0]![0], radiusLy));
  const i = Math.max(
    1,
    table.findIndex((row) => row[0] >= ly),
  );
  const [r0, g0, s0] = table[i - 1]!;
  const [r1, g1, s1] = table[i]!;
  const t = Math.log(ly / r0) / Math.log(r1 / r0);
  return out.set(g0 * (g1 / g0) ** t, s0 + (s1 - s0) * t);
}

/** Local star density along the leg, 0..1: the leg's own value rising toward that of the next region. */
export function starDensityAt(backdrop: CruiseBackdrop, progress: number): number {
  const { regionFrom, regionTo, starDensity } = backdrop;
  const rise = Math.max(0, TUNING.crowding[regionTo] - TUNING.crowding[regionFrom]);
  return Math.min(1, Math.max(0, starDensity + rise * Math.min(1, Math.max(0, progress))));
}

/** Clusters, glowing clouds and one far spiral, placed apart from each other and off the nose. */
export function skyPieces(seed: number): SkyPiece[] {
  const rng = makeRng(seed).fork('sky-pieces');
  const t = TUNING.pieces;
  const side = () => (rng.chance(0.5) ? 1 : -1);
  const pieces: SkyPiece[] = [];
  const add = (
    kind: SkyPiece['kind'],
    size: readonly [number, number],
    strength: readonly [number, number],
    latitude: readonly [number, number],
    offAxis: readonly [number, number],
  ) => {
    for (let i = 0; i < t.tries; i++) {
      const y = side() * rng.range(...latitude);
      const angle = side() * rng.range(...offAxis);
      const flat = Math.sqrt(1 - y * y);
      const direction = new Vector3(flat * Math.sin(angle), y, -flat * Math.cos(angle));
      if (pieces.some((p) => p.direction.angleTo(direction) < t.apart)) continue;
      pieces.push({
        kind,
        direction,
        size: rng.range(...size),
        seed: rng.range(0, 50),
        tilt: rng.range(-1.2, 1.2),
        strength: rng.range(...strength),
      });
      return;
    }
  };
  add(PIECE_KIND.spiral, t.spiralSize, t.spiralLight, [0.28, 0.5], [0.35, 0.8]);
  for (let n = rng.int(...t.clouds); n > 0; n--)
    add(PIECE_KIND.cloud, t.cloudSize, t.cloudLight, [0.02, 0.3], [0.3, 2.6]);
  for (let n = rng.int(...t.clusters); n > 0; n--)
    add(PIECE_KIND.cluster, t.clusterSize, t.clusterLight, [0.12, 0.6], [0.2, 2.2]);
  return pieces;
}

/** Shader form of the pieces: (direction, size) and (kind, seed, tilt, strength), padded to MAX_PIECES. */
export function pieceUniforms(pieces: readonly SkyPiece[]): { at: Vector4[]; look: Vector4[] } {
  const at: Vector4[] = [];
  const look: Vector4[] = [];
  for (let i = 0; i < MAX_PIECES; i++) {
    const p = pieces[i];
    at.push(p ? new Vector4(...p.direction.toArray(), p.size) : new Vector4(0, 1, 0, 1));
    look.push(p ? new Vector4(p.kind, p.seed, p.tilt, p.strength) : new Vector4());
  }
  return { at, look };
}
