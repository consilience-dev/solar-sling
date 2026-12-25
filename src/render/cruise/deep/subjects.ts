import { type Color, Vector3 } from 'three';
import type { SkyPlace } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PALETTES } from '../../core/palettes';
import { PIECE_KIND } from '../sky/galaxy';
import type { PlaceLook } from '../sky/place';
import type { GalaxyLook } from './galaxy';
import { NEBULA_COLORS, type NebulaKind, type NebulaLook } from './nebula';

const TUNING = {
  /** Number of the whole spiral among the subjects of the sky, see `MOODS` in ../sky/place.ts. */
  spiral: 3,
  /** Where the middle of a cloud lies: to the side and up, as tangents of angles off the nose. */
  cloud: { side: [0.05, 0.4], up: [-0.05, 0.3] },
  tilt: 0.5,
  /** How much of the colours of the place a cloud takes. The rest is that of the pictures that PG picked. */
  own: { cloud: 0.4, ring: 0.2 },
  /** Brightest channel of the colours of a place. */
  bright: 1.1,
  /** Least and most lean of a small galaxy: the part of its axis that points at us. */
  lean: [0.2, 0.62],
  /** Light of a galaxy far away and of the one that a place is about. */
  gain: { far: 0.5, whole: 1 },
  /** Size of the galaxy that a place is about, as a share of its subject: small and sharp reads as immense and far away. 1 is the large one. */
  immense: 1 / 3,
} as const;

/** What stands in the sky at one end of a leg, finer than the painted sky can hold. */
export interface Subjects {
  nebula: NebulaLook | null;
  galaxies: GalaxyLook[];
  /** One of them is what the place is about, so its map has to be fine. */
  hasWhole: boolean;
}

function galaxyAt(at: Vector3, size: number, lean: number, tilt: number, gain: number): GalaxyLook {
  const right = new Vector3().crossVectors(at, new Vector3(0, 1, 0)).normalize();
  const flat = right.applyAxisAngle(at, tilt + Math.PI / 2);
  const pole = at
    .clone()
    .multiplyScalar(-lean)
    .addScaledVector(flat, Math.sqrt(1 - lean * lean));
  return { way: at.clone(), away: 1 / size, pole: pole.normalize(), turned: tilt * 5, gain };
}

const mixed = (kind: NebulaKind, place: SkyPlace) => {
  const colors = NEBULA_COLORS[kind];
  const [, shadow, mid, , accent] = PALETTES[place.palette] as [Color, Color, Color, Color, Color];
  const second = place.accent ? (PALETTES[place.accent][2] as Color) : accent;
  const blend = (base: Color, own: Color) => {
    const most = Math.max(own.r, own.g, own.b, 1e-3);
    return base.clone().lerp(own.clone().multiplyScalar(TUNING.bright / most), TUNING.own[kind]);
  };
  return {
    hot: blend(colors.hot, second),
    warm: blend(colors.warm, mid),
    cool: blend(colors.cool, shadow),
    ember: colors.ember.clone(),
  };
};

/** Pure: the same place always has the same things in its sky. */
export function subjectsOf(place: SkyPlace | undefined, look: PlaceLook): Subjects {
  const rng = makeRng(place?.seed ?? 0).fork('deep-subjects');
  const galaxies = look.pieces
    .filter((p) => p.kind === PIECE_KIND.spiral)
    .map((p) => galaxyAt(p.direction, p.size, rng.range(...TUNING.lean), p.tilt, TUNING.gain.far));
  const { x, y, z, w: size } = look.heroAt;
  const at = new Vector3(x, y, z);
  const hasWhole = look.heroLook.x === TUNING.spiral;
  // Flattening is how much wider than high it is seen: the same as how far its axis leans away from us.
  if (hasWhole)
    galaxies.push(
      galaxyAt(at, size * TUNING.immense, 1 / look.heroLook.w, look.heroLook.z, TUNING.gain.whole),
    );
  let nebula: NebulaLook | null = null;
  if (place && (place.kind === 'nebula' || place.kind === 'remnant')) {
    const kind: NebulaKind = place.kind === 'nebula' ? 'cloud' : 'ring';
    const { cloud } = TUNING;
    const side = (rng.chance(0.5) ? 1 : -1) * rng.range(...cloud.side);
    const way = kind === 'ring' ? at : new Vector3(side, rng.range(...cloud.up), -1).normalize();
    nebula = {
      ...{ kind, way, seed: place.seed, tilt: rng.range(-TUNING.tilt, TUNING.tilt) },
      ...mixed(kind, place),
    };
  }
  return { nebula, galaxies, hasWhole };
}
