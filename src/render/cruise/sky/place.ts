import { Vector2, Vector3, Vector4 } from 'three';
import type { PaletteId } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PIECE_KIND, type SkyPiece } from './galaxy';

/** What the sky of a system shows. The painted 2D sky and the flight sky draw the same one. */
export type PlaceKind =
  'nebula' | 'open' | 'plane' | 'cluster' | 'halo' | 'bulge' | 'darkCloud' | 'remnant';

export interface SkyPlace {
  kind: PlaceKind;
  seed: number;
  palette: PaletteId;
  accent: PaletteId | null;
}

interface Mood {
  /** Number of the subject in bake.frag.glsl, 0 for none. */
  hero: number;
  /** Factors on the painted clouds, the light of the galaxy, and its dust lanes. */
  clouds: number;
  glow: number;
  lanes: number;
  /** Point stars added for the subject. */
  stars?: 'cluster' | 'wall' | 'band';
  /** Brightness of the empty sky. */
  deep: number;
  /** Angular radius of the subject, rad. */
  size: readonly [number, number];
  /** How far the subject stands to the side and above or below the nose, rad. */
  side: readonly [number, number];
  lift: readonly [number, number];
  /** Flattening of the subject. */
  squash: readonly [number, number];
  /** Share of the usual point stars, and size of the set pieces. Absent = 1. */
  crowd?: number;
  pieceSize?: number;
  /** Set pieces that may share the sky with it. */
  pieces: ReadonlyArray<SkyPiece['kind']>;
}

const { cluster, cloud, spiral } = PIECE_KIND;
const NONE = [0, 0] as const;
const ROUND = [1, 1] as const;

const MOODS: Record<PlaceKind, Mood> = {
  nebula: {
    hero: 0,
    clouds: 1,
    glow: 1,
    lanes: 1,
    deep: 1,
    size: NONE,
    side: NONE,
    lift: NONE,
    squash: ROUND,
    pieces: [cluster, cloud, spiral],
  },
  open: {
    hero: 0,
    clouds: 0,
    glow: 0.05,
    lanes: 1,
    crowd: 0.55,
    pieceSize: 0.32,
    deep: 0.22,
    size: NONE,
    side: NONE,
    lift: NONE,
    squash: ROUND,
    pieces: [spiral],
  },
  plane: {
    hero: 1,
    clouds: 0.25,
    glow: 0.3,
    lanes: 1,
    stars: 'band',
    deep: 0.45,
    size: [0.11, 0.15],
    side: NONE,
    lift: NONE,
    squash: ROUND,
    pieces: [cluster],
  },
  cluster: {
    hero: 2,
    clouds: 0.08,
    glow: 0.12,
    lanes: 1,
    stars: 'cluster',
    pieceSize: 0.5,
    crowd: 0.8,
    deep: 0.4,
    size: [0.2, 0.27],
    side: [0.32, 0.5],
    lift: [0.14, 0.26],
    squash: ROUND,
    pieces: [spiral],
  },
  halo: {
    hero: 3,
    clouds: 0.06,
    glow: 0.07,
    lanes: 1,
    crowd: 0.7,
    deep: 0.35,
    size: [0.5, 0.62],
    side: [0.3, 0.45],
    lift: [0.2, 0.3],
    squash: [1.7, 2.6],
    pieces: [cluster],
  },
  bulge: {
    hero: 4,
    clouds: 0.25,
    glow: 0.22,
    lanes: 1.1,
    stars: 'wall',
    deep: 0.6,
    size: [0.6, 0.75],
    side: [0.35, 0.55],
    lift: [0.18, 0.32],
    squash: [1.2, 1.6],
    pieces: [cluster],
  },
  darkCloud: {
    hero: 5,
    clouds: 0.04,
    glow: 0.1,
    lanes: 0.8,
    stars: 'wall',
    deep: 0.5,
    size: [0.26, 0.34],
    side: [0.24, 0.42],
    lift: [0, 0.08],
    squash: ROUND,
    pieces: [cluster],
  },
  remnant: {
    hero: 6,
    clouds: 0.08,
    glow: 0.12,
    lanes: 1,
    pieceSize: 0.5,
    crowd: 0.8,
    deep: 0.45,
    size: [0.3, 0.42],
    side: [0.36, 0.52],
    lift: [0.12, 0.24],
    squash: [1, 1.15],
    pieces: [cluster, spiral],
  },
};

/** One end of a leg as the bake shader wants it. */
export interface PlaceLook {
  /** Clouds, glow, lanes. */
  mood: Vector3;
  /** Direction and angular radius of the subject. */
  heroAt: Vector4;
  /** Its number, noise offset, tilt, flattening. */
  heroLook: Vector4;
  /** Colour temperature of its stars, 10,000 K, and a free random number. */
  heroStars: Vector2;
  pieces: SkyPiece[];
  /** Stars of the subject that are drawn as points: a cluster, or a wide wall of stars. */
  stars: {
    direction: Vector3;
    size: number;
    young: boolean;
    shape: 'cluster' | 'wall' | 'band';
    tilt: number;
  } | null;
}

export const darkness = (place?: SkyPlace): number => MOODS[place?.kind ?? 'nebula'].deep;
/** Share of the usual point stars in its sky. */
export const crowdOf = (place?: SkyPlace): number => MOODS[place?.kind ?? 'nebula'].crowd ?? 1;

/** Where the subject stands and how it looks. Pure: the same place always gives the same sky. */
export function placeLook(place: SkyPlace | undefined, legPieces: readonly SkyPiece[]): PlaceLook {
  const mood = MOODS[place?.kind ?? 'nebula'];
  const rng = makeRng(place?.seed ?? 0).fork('sky-place');
  const sign = () => (rng.chance(0.5) ? 1 : -1);
  const angle = sign() * rng.range(...mood.side);
  const y = Math.sin(sign() * rng.range(...mood.lift));
  const flat = Math.sqrt(1 - y * y);
  const at = new Vector3(flat * Math.sin(angle), y, -flat * Math.cos(angle));
  const size = rng.range(...mood.size);
  const young = rng.chance(0.5);
  const tilt = rng.range(-0.6, 0.6);
  return {
    mood: new Vector3(mood.clouds, mood.glow, mood.lanes),
    heroAt: new Vector4(at.x, at.y, at.z, Math.max(size, 0.01)),
    heroLook: new Vector4(mood.hero, rng.range(0, 50), tilt, rng.range(...mood.squash)),
    heroStars: new Vector2(young ? 1.7 : 0.5, rng.float()),
    stars: mood.stars
      ? { direction: at, size, young: young && mood.stars === 'cluster', shape: mood.stars, tilt }
      : null,
    pieces: legPieces
      .map((p) => ({ ...p, size: p.size * (mood.pieceSize ?? 1) }))
      .filter(
        (p) =>
          mood.pieces.includes(p.kind) &&
          (mood.hero < 2 || p.direction.angleTo(at) > size + p.size + 0.1),
      ),
  };
}
