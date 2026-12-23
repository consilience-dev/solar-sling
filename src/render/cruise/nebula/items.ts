import { type Color, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import type { CruiseHazard, NebulaSpec, PaletteId } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import { PALETTES } from '../../core/palettes';

export type CloudHazard = Extract<CruiseHazard, { kind: 'dust' | 'darkCloud' }>;
/** Scenery from the leg's backdrop, or a hazard. A hazard may carry a palette; by default it uses its warning look. */
export type NebulaItem = NebulaSpec | { hazard: CloudHazard; palette?: PaletteId; seed?: number };

export type CloudKind = NebulaSpec['kind'] | 'dust';

/** A place on the palette (0 deep .. 4 accent, fractions blend) and how bright it is painted. */
type Role = readonly [stop: number, level: number];
interface Look {
  hot: Role;
  skin: Role;
  body: Role;
  dust: Role;
  gain: number;
  /** Temperature of the light that dust scatters, K. */
  lightK: number;
  /** Distance of the inner star from the centre, and its reach. 0 = no star inside. */
  star: {
    off: readonly [number, number];
    reach: number;
    tempK: number;
    flux: number;
    company: number;
  };
  /** Range of the squeeze along each axis of the cloud. Uneven numbers break up the round outline. */
  stretch: readonly (readonly [number, number])[];
  defines: Record<string, string>;
}

const TORN = [
  [0.6, 0.72],
  [1.1, 1.7],
  [1.9, 2.8],
] as const;
/** Hazards stay round, because the simulation treats them as spheres. */
const ROUND = [
  [1, 1.08],
  [1, 1.08],
  [1, 1.08],
] as const;
const LOPSIDED = [
  [0.86, 0.95],
  [1.05, 1.3],
  [1.1, 1.5],
] as const;

const COMMON = { SHADE_REACH: '0.13', MIN_STEP: '0.5', RIM: '1.6', CLEARING: '0.15' };

const TUNING = {
  seedSpread: 40,
  /** Hazards fill the whole radius that the simulation tests, and their edges are ragged only a little. */
  looks: {
    emission: {
      hot: [4, 1.5],
      skin: [3, 1.15],
      body: [2, 0.85],
      dust: [1, 0.5],
      gain: 1.6,
      lightK: 9000,
      star: { off: [0.1, 0.3], reach: 1, tempK: 26_000, flux: 9, company: 9 },
      stretch: TORN,
      defines: { KIND_EMISSION: '', LINES: '', SHADED: '', SHADE: '2.6' },
    },
    reflection: {
      hot: [3, 1.8],
      skin: [2.7, 1.1],
      body: [2, 0.9],
      dust: [1, 0.6],
      gain: 0.9,
      lightK: 15_000,
      star: { off: [0.05, 0.22], reach: 1, tempK: 15_000, flux: 14, company: 5 },
      stretch: TORN,
      defines: { KIND_REFLECTION: '', SHADED: '', SHADE: '1.6' },
    },
    dark: {
      hot: [3.6, 1.1],
      skin: [2.6, 0.6],
      body: [1.3, 0.55],
      dust: [1, 0.22],
      gain: 0.8,
      lightK: 6000,
      star: { off: [0, 0], reach: 0, tempK: 0, flux: 0, company: 0 },
      stretch: TORN,
      defines: {
        KIND_DARK: '',
        SHADED: '',
        SHADE: '2.4',
        SIGMA: '34.0',
        CORE: '0.0',
        RAGGED: '1.7',
        HULL_FROM: '0.25',
        HULL_TO: '1.1',
        FADE_FROM: '0.6',
        THINNING: '0.75',
      },
    },
    dust: {
      hot: [2.25, 2.2],
      skin: [2.8, 0.5],
      body: [1.45, 0.55],
      dust: [1, 0.3],
      gain: 1,
      lightK: 4800,
      star: { off: [0, 0], reach: 0, tempK: 0, flux: 0, company: 0 },
      stretch: ROUND,
      defines: {
        KIND_DUST: '',
        SHADED: '',
        SHADE: '2.2',
        SIGMA: '46.0',
        CORE: '0.3',
        RAGGED: '0.42',
        HULL_FROM: '0.66',
        HULL_TO: '1.0',
        FADE_FROM: '0.86',
        THINNING: '0.0',
      },
    },
    remnant: {
      hot: [4, 1],
      skin: [2.6, 1.2],
      body: [2, 0.8],
      dust: [1, 0.3],
      gain: 1,
      lightK: 9000,
      star: { off: [0, 0], reach: 0, tempK: 0, flux: 0, company: 0 },
      stretch: LOPSIDED,
      defines: { KIND_REMNANT: '', LINES: '', SHADE: '0.0' },
    },
    planetary: {
      hot: [2.7, 1],
      skin: [4, 1],
      body: [2, 0.9],
      dust: [1, 0.3],
      gain: 1.1,
      lightK: 9000,
      star: { off: [0, 0], reach: 1, tempK: 60_000, flux: 16, company: 0 },
      stretch: ROUND,
      defines: { KIND_PLANETARY: '', LINES: '', SHADE: '0.0' },
    },
  } satisfies Record<CloudKind, Look> as Record<CloudKind, Look>,
  darkHazard: {
    CORE: '0.32',
    RAGGED: '0.45',
    HULL_FROM: '0.62',
    HULL_TO: '1.0',
    SIGMA: '60.0',
    FADE_FROM: '0.86',
    THINNING: '0.0',
  },
  hazardPalette: { dust: 'amber', darkCloud: 'violet' } satisfies Record<
    CloudHazard['kind'],
    PaletteId
  >,
  /** Small stars born with the main one, spread over this share of the radius. */
  companySpread: 0.4,
  companyFlux: [0.4, 2.2] as const,
  companyK: [7000, 24_000] as const,
};

export interface CloudStar {
  /** World position. */
  position: Vector3;
  tempK: number;
  flux: number;
}

/** Everything the renderer needs to know about one cloud. */
export interface Cloud {
  kind: CloudKind;
  hazard: boolean;
  center: Vector3;
  radius: number;
  seed: Vector3;
  stretch: Vector3;
  /** World directions to the cloud's own frame. */
  toLocal: Matrix3;
  /** Position of the inner star in the cloud's frame, and its reach (0 = none). */
  starLocal: Vector3;
  starReach: number;
  stars: CloudStar[];
  colors: { hot: Color; skin: Color; body: Color; dust: Color };
  lightK: number;
  gain: number;
  /** Glows in spectral lines. Other clouds only scatter light. */
  glowing: boolean;
  defines: Record<string, string>;
}

export function resolveCloud(item: NebulaItem): Cloud {
  const isHazard = 'hazard' in item;
  const place = isHazard ? item.hazard : item;
  const kind: CloudKind = isHazard ? (item.hazard.kind === 'dust' ? 'dust' : 'dark') : item.kind;
  const palette = isHazard
    ? (item.palette ?? TUNING.hazardPalette[item.hazard.kind])
    : item.palette;
  // Hazards have no seed of their own, so their place on the course stands in for one.
  const seed = isHazard
    ? (item.seed ??
      derive(0, 'cloud', Math.round(place.x), Math.round(place.y), Math.round(place.z)))
    : item.seed;
  const rng = makeRng(derive(seed, 'nebula', kind));
  const look = TUNING.looks[kind];
  const stops = PALETTES[palette];
  const paint = ([stop, level]: Role) => {
    const low = Math.min(stops.length - 2, Math.floor(stop));
    return stops[low]!.clone()
      .lerp(stops[low + 1]!, stop - low)
      .multiplyScalar(level);
  };
  const colors = {
    hot: paint(look.hot),
    skin: paint(look.skin),
    body: paint(look.body),
    dust: paint(look.dust),
  };

  // Sim z points forward, world z points back.
  const center = new Vector3(place.x, place.y, -place.z);
  const direction = (length: number) => {
    const z = rng.range(-1, 1);
    const a = rng.range(0, 2 * Math.PI);
    const s = Math.sqrt(1 - z * z);
    return new Vector3(s * Math.cos(a), s * Math.sin(a), z).multiplyScalar(length);
  };
  const spin = new Quaternion().setFromAxisAngle(direction(1), rng.range(0, 2 * Math.PI));
  const toLocal = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(spin));
  const starLocal = direction(rng.range(...look.star.off));
  const stars: CloudStar[] = [];
  const toWorld = spin.clone().invert();
  const addStar = (local: Vector3, tempK: number, flux: number) =>
    stars.push({
      position: local.clone().applyQuaternion(toWorld).multiplyScalar(place.radius).add(center),
      tempK,
      flux,
    });
  if (look.star.flux > 0) addStar(starLocal, look.star.tempK, look.star.flux);
  for (let i = 0; i < look.star.company; i++) {
    const at = direction(TUNING.companySpread * rng.float()).add(starLocal);
    addStar(at, rng.range(...TUNING.companyK), rng.range(...TUNING.companyFlux));
  }

  const [sx, sy, sz] = (isHazard ? ROUND : look.stretch).map((range) => rng.range(...range));
  const spread = TUNING.seedSpread;
  return {
    kind,
    hazard: isHazard,
    center,
    radius: place.radius,
    seed: new Vector3(rng.range(0, spread), rng.range(0, spread), rng.range(0, spread)),
    stretch: new Vector3(sx, sy, sz),
    toLocal,
    starLocal,
    starReach: look.star.reach,
    stars,
    colors,
    lightK: look.lightK,
    gain: look.gain,
    glowing: 'LINES' in look.defines,
    defines: {
      ...COMMON,
      ...look.defines,
      ...(isHazard && kind === 'dark' ? TUNING.darkHazard : {}),
    },
  };
}
