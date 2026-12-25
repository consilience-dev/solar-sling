import { Vector2, Vector3, Vector4 } from 'three';
import type { PlaceKind, SkyPlace } from '@/contracts';
import { makeRng } from '@/core/prng';
import { skySubject } from '../../transit/backdrop/compose';
import { describePlace, YOUNG_CLUSTER } from '../../transit/backdrop/places';
import { PIECE_KIND, type SkyPiece } from './galaxy';

const TUNING = {
  /**
   * The painting is a flat picture one unit high. This many units of the picture plane one unit
   * in front of the eye put its subject about where it stood, a little closer to the nose.
   */
  spread: 1.1,
  /** Look of the band when the painting has no say: a noise offset of any size. */
  seedSpread: 50,
  /** Range of the width and height of the galaxy's glow, and of the strength of its dust lanes. */
  centreWidth: [0.9, 1.6],
  centreHeight: [0.6, 1.05],
  centreDust: [0.55, 1.5],
} as const;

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
  /** Angular radius of the subject in rad per unit of its radius in the painting. */
  scale: number;
  /** Least angle between the subject and the nose, rad, so that it does not hide the target. */
  clear: number;
  /** Share of the usual point stars, and size of the set pieces. Absent = 1. */
  crowd?: number;
  pieceSize?: number;
  /** Set pieces that may share the sky with it. */
  pieces: ReadonlyArray<SkyPiece['kind']>;
}

const { cluster, cloud, spiral } = PIECE_KIND;

const MOODS: Record<PlaceKind, Mood> = {
  nebula: {
    hero: 0,
    // The great cloud of the place is drawn apart (../deep). What is painted here is the gas around it.
    clouds: 0.45,
    glow: 1,
    lanes: 1,
    deep: 1,
    scale: 0,
    clear: 0,
    pieces: [cluster, cloud, spiral],
  },
  open: {
    hero: 0,
    clouds: 0,
    glow: 0.05,
    lanes: 1,
    crowd: 0.55,
    pieceSize: 0.32,
    deep: 0.45,
    scale: 0,
    clear: 0,
    pieces: [spiral],
  },
  plane: {
    hero: 1,
    clouds: 0.25,
    glow: 0.3,
    lanes: 1,
    stars: 'band',
    deep: 0.45,
    scale: 0.65,
    clear: 0,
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
    scale: 3.8,
    clear: 0.34,
    pieces: [spiral],
  },
  halo: {
    hero: 3,
    clouds: 0.06,
    glow: 0.07,
    lanes: 1,
    crowd: 0.7,
    deep: 0.35,
    scale: 1,
    clear: 0.36,
    pieces: [cluster],
  },
  bulge: {
    hero: 4,
    clouds: 0.25,
    glow: 0.22,
    lanes: 1.1,
    stars: 'wall',
    deep: 0.6,
    scale: 0.8,
    clear: 0.42,
    pieces: [cluster],
  },
  darkCloud: {
    hero: 5,
    clouds: 0.04,
    glow: 0.1,
    lanes: 0.8,
    stars: 'wall',
    deep: 0.5,
    scale: 2,
    clear: 0.3,
    pieces: [cluster],
  },
  remnant: {
    // Its shell is drawn apart, with depth: ../deep.
    hero: 0,
    clouds: 0.08,
    glow: 0.12,
    lanes: 1,
    pieceSize: 0.5,
    crowd: 0.8,
    deep: 0.45,
    scale: 0.95,
    clear: 0.4,
    pieces: [cluster, spiral],
  },
};

/** One end of a leg as the bake shader wants it. */
export interface PlaceLook {
  /** Clouds, glow, lanes. */
  mood: Vector3;
  /** Width and height of the glow of the galaxy, so that no two skies share the same centre. */
  centre: Vector2;
  /** Direction and angular radius of the subject. */
  heroAt: Vector4;
  /** Its number, noise offset, tilt, flattening. */
  heroLook: Vector4;
  /** Colour temperature of its stars, 10,000 K (for a dark cloud: 1 rooted, 0 floating), and a free random number. */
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

const isYoung = ({ seed, palette, accent }: SkyPlace): boolean =>
  describePlace({
    kind: 'cluster',
    seed,
    palette,
    accent,
    nebulaDensity: 0,
    starDensity: 0,
    features: [],
  }).variant > YOUNG_CLUSTER;

/** The direction of a point of the painting, at least `clear` rad off the nose. */
function directionOf(x: number, y: number, clear: number): Vector3 {
  const at = new Vector3(x * TUNING.spread, y * TUNING.spread, -1);
  const across = Math.hypot(at.x, at.y);
  const least = Math.tan(clear);
  if (across > 0 && across < least) {
    at.x *= least / across;
    at.y *= least / across;
  }
  return at.normalize();
}

/**
 * Where the subject stands and how it looks. The painting of the same system has the last word on
 * side, height, size, tilt and age. Pure: the same place always gives the same sky.
 */
export function placeLook(place: SkyPlace | undefined, legPieces: readonly SkyPiece[]): PlaceLook {
  const kind = place?.kind ?? 'nebula';
  const mood = MOODS[kind];
  const rng = makeRng(place?.seed ?? 0).fork('sky-place');
  const shape = rng.fork('centre');
  const subject = place ? skySubject(kind, place.seed) : null;
  const { x, y, radius, angle, squash } = subject ?? { x: 0, y: 0, radius: 0, angle: 0, squash: 1 };
  const at = directionOf(x, y, mood.clear);
  const size = Math.max(radius * mood.scale, 0.01);
  const young = place !== undefined && kind === 'cluster' && isYoung(place);
  const rooted = kind === 'darkCloud' && squash > 0;
  // A band leans by a slope, a dark cloud hangs from the direction it grows out of.
  const tilt =
    kind === 'plane' ? Math.tan(angle) : kind === 'darkCloud' ? -Math.PI / 2 - angle : -angle;
  return {
    mood: new Vector3(
      // A leg without places has no great cloud apart, so its own gas is all there is.
      place ? mood.clouds : 1,
      mood.glow,
      mood.lanes * (place ? shape.range(...TUNING.centreDust) : 1),
    ),
    centre: place
      ? new Vector2(shape.range(...TUNING.centreWidth), shape.range(...TUNING.centreHeight))
      : new Vector2(1, 1),
    heroAt: new Vector4(at.x, at.y, at.z, size),
    heroLook: new Vector4(
      mood.hero,
      rng.range(0, TUNING.seedSpread),
      tilt,
      kind === 'darkCloud' ? 1 : squash,
    ),
    heroStars: new Vector2(kind === 'darkCloud' ? Number(rooted) : young ? 1.7 : 0.5, rng.float()),
    stars: mood.stars ? { direction: at, size, young, shape: mood.stars, tilt } : null,
    pieces: legPieces
      .map((p) => ({ ...p, size: p.size * (mood.pieceSize ?? 1) }))
      .filter(
        (p) =>
          mood.pieces.includes(p.kind) &&
          (mood.scale === 0 || p.direction.angleTo(at) > size + p.size + 0.1),
      ),
  };
}
