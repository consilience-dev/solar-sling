import { smoothstep, tan } from '@/core/dmath';
import type { Ground } from './ground';
import { hash, newSlope, noise } from './noise';
import type { Lie, Tone } from './paint';
import { directionOf, pow2, type TileId } from './tile';

/**
 * Where trees grow. One rule says how much of a place is under trees. The colour of the ground asks it, so that a forest
 * is a dark land from orbit, and every single tree asks it too, so that the same forest stands there on landing.
 */
export interface ForestSpec {
  /** The share of the land that is good for them, about 0 to 1. */
  share: number;
  /** Heights where they thrive and where none are left, m. */
  low: number;
  high: number;
  /** Slopes where they get few and where none hold on, m to the m. */
  slopes: readonly [number, number];
  /** The cosine between the place and the star where it is too cold for any, and where it is warm enough for all. */
  warm: readonly [number, number];
  /** On a planet that turns, that cosine is the one of the latitude. */
  isPolar?: boolean;
  /** None grow lower than this, m: the edge of the sea. */
  above?: number;
  /** What the roof of leaves gives back of the light, seen from above with the gaps in it. */
  roof: Tone;
  /** How far a tree stands off the middle of its place, as a share of it, if not `FOREST.astray`. */
  astray?: number;
  /** The usual height of a grown tree, m. */
  tall: number;
  /** Glades that somebody cut: longitude and latitude in degrees, and half the width, m. */
  glades: readonly (readonly [longitude: number, latitude: number, reach: number])[];
}

/** The trees of one square of land, ready to draw. */
export interface GroveData extends TileId {
  /** From the planet's middle, m. The trees' places are measured from there. */
  middle: [number, number, number];
  /** For each tree where its foot is, m, and how tall it is, m. */
  place: Float32Array;
  /** For each tree which way it is turned, its shape, its colour, and how far in the wood it stands: 0 to 255. */
  nature: Uint8Array;
}

export const FOREST = {
  /** One place for a tree is so wide, m, about, and a square of land has so many of them along a side. */
  room: 8.2,
  side: 40,
  /** A tree stands off the middle of its place by up to this share of it. */
  astray: 0.42,
  /** Width of the woods, m, widest first, and how much each size counts. */
  woods: [
    [830_000, 0.7],
    [210_000, 0.6],
    [52_000, 0.5],
    [13_000, 0.4],
    [3100, 0.3],
    [740, 0.24],
    [170, 0.18],
  ] as const,
  seen: [2, 4] as const,
  /** How much more grows down in gullies. */
  gully: 0.3,
  /** From the thinnest to the thickest wood in this step of the sum above. */
  rim: 0.22,
  /** The rim of a glade is so soft, as a share of its reach. */
  glade: 0.5,
  /** Trees at the rim of a wood, and the smallest, as a share of the usual height. */
  young: 0.45,
  spread: 0.5,
  /** The slope that a tree feels is that over so many metres. */
  feels: 6,
};

const bit = newSlope();
const spot: [number, number, number] = [0, 0, 0];
const RAD = Math.PI / 180;

/** How much of a place is under trees, 0 to 1. `x, y, z` is the unit direction, `cell` how far apart the points are. */
export function forestAt(
  spec: Readonly<ForestSpec>,
  { height, slope, gully, noon }: Readonly<Lie>,
  x: number,
  y: number,
  z: number,
  radius: number,
  cell: number,
): number {
  if (spec.above !== undefined && height < spec.above) return 0;
  const sun = spec.isPolar ? Math.sqrt(1 - y * y) : noon;
  const warm = smoothstep(spec.warm[0], spec.warm[1], sun);
  if (warm <= 0) return 0;
  const holds = 1 - smoothstep(spec.slopes[0], spec.slopes[1], slope);
  if (holds <= 0) return 0;
  const { woods, seen, rim } = FOREST;
  let sum = 1.6 * (spec.share - 0.5) + FOREST.gully * gully;
  sum -= 1.2 * smoothstep(spec.low, spec.high, height);
  for (let i = 0; i < woods.length; i++) {
    const [wide, much] = woods[i]!;
    const share = smoothstep(seen[0], seen[1], wide / cell);
    if (share <= 0) break;
    const k = radius / wide;
    noise(x * k, y * k, z * k, 8101 + i, bit);
    sum += bit.h * much * share;
  }
  let cover = smoothstep(-rim, rim, sum) * holds * warm;
  for (const [longitude, latitude, reach] of spec.glades) {
    const flat = cosOf(latitude);
    const dx = x - sinOf(longitude) * flat;
    const dy = y - sinOf(latitude);
    const dz = z - cosOf(longitude) * flat;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz) * radius;
    if (far < reach) cover *= smoothstep(reach * (1 - FOREST.glade), reach, far);
  }
  return cover;
}
// A turn is known once for each angle, since every tree asks.
const sines = new Map<number, number>();
function sinOf(degrees: number): number {
  let s = sines.get(degrees);
  if (s === undefined) {
    // By the half angle's tangent, which is the same in every engine.
    const t = tan((degrees * RAD) / 2);
    s = (2 * t) / (1 + t * t);
    sines.set(degrees, s);
  }
  return s;
}
const cosOf = (degrees: number): number => sinOf(degrees + 90);

/** How often a side of the planet is halved until a square of it holds `FOREST.side` places along a side. */
export function groveLevel(radius: number): number {
  const wide = FOREST.room * FOREST.side;
  let level = 0;
  for (let w = (radius * Math.PI) / 2; w > wide * 1.4; w /= 2) level++;
  return level;
}

/** Every tree of one square of land. The same square has the same trees each time. */
export function growGrove(
  ground: Ground,
  spec: Readonly<ForestSpec>,
  id: TileId,
  sun: readonly number[],
): GroveData {
  const { side, young, spread, feels } = FOREST;
  const astray = spec.astray ?? FOREST.astray;
  const { radius, seed } = ground.spec;
  const wide = 2 / pow2(id.level);
  const at = (n: number, i: number) => (n + i / side) * wide - 1;
  directionOf(id.face, at(id.x, side / 2), at(id.y, side / 2), spot);
  const base = radius + ground.height(...spot, feels);
  const middle: [number, number, number] = [spot[0] * base, spot[1] * base, spot[2] * base];
  const place: number[] = [];
  const nature: number[] = [];
  const lie: Lie = { height: 0, slope: 0, gully: 0, noon: 0 };
  // A first look at a few places: most land has no trees at all, and is done with at once.
  let any = false;
  for (let j = 0; j <= 4 && !any; j++)
    for (let i = 0; i <= 4 && !any; i++) {
      directionOf(id.face, at(id.x, (i * side) / 4), at(id.y, (j * side) / 4), spot);
      any = coverAt(ground, spec, lie, sun, feels) > 0;
    }
  if (any)
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const h = hash(id.x * side + i, id.y * side + j, id.face, seed + 8011);
        const part = (shift: number) => ((h >>> shift) & 255) / 255;
        const u = i + 0.5 + (2 * part(0) - 1) * astray;
        const v = j + 0.5 + (2 * part(8) - 1) * astray;
        directionOf(id.face, at(id.x, u), at(id.y, v), spot);
        const cover = coverAt(ground, spec, lie, sun, feels);
        const luck = part(16);
        if (luck >= cover) continue;
        const more = hash(h, i, j, 77);
        const size = young + (1 - young) * cover;
        const tall = spec.tall * size * (1 - spread / 2 + (spread * (more & 255)) / 255);
        // The foot stands a little in the ground, which may be bent below the tree.
        const r = radius + lie.height - 0.3;
        for (let k = 0; k < 3; k++) place.push(spot[k]! * r - middle[k]!);
        place.push(tall);
        nature.push((more >>> 8) & 255, (more >>> 16) & 255, more >>> 24, Math.round(cover * 255));
      }
  return {
    ...{ face: id.face, level: id.level, x: id.x, y: id.y, middle },
    ...{ place: Float32Array.from(place), nature: Uint8Array.from(nature) },
  };
}

/** The cover at `spot`, with what the ground is like there in `lie`. */
function coverAt(
  ground: Ground,
  spec: Readonly<ForestSpec>,
  lie: Lie,
  sun: readonly number[],
  feels: number,
): number {
  const [x, y, z] = spot;
  lie.height = ground.height(x, y, z, feels);
  lie.slope = ground.slope;
  lie.gully = ground.gully;
  lie.noon = x * sun[0]! + y * sun[1]! + z * sun[2]!;
  return forestAt(spec, lie, x, y, z, ground.spec.radius, feels);
}
