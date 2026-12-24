import type { GroundSpec } from './ground';
import type { PaintSpec } from './paint';
import type { MapHead } from './unpack';

/** A map that has to be fetched, and where its file is. */
export interface MapFile extends MapHead {
  file: string;
}
export interface WorldGround extends Omit<GroundSpec, 'maps'> {
  files: readonly MapFile[];
  paint: PaintSpec;
}

const GREY: PaintSpec = {
  ...{ dust: [0.13, 0.125, 0.115], sand: [0.09, 0.086, 0.08], scree: [0.12, 0.115, 0.105] },
  ...{ rock: [0.15, 0.143, 0.132], rock2: [0.1, 0.096, 0.09] },
  lands: 0.6,
};

const bare = {
  files: [],
  paint: GREY,
  plains: 0.006,
  slopes: 0.05,
  gullies: 0,
  layers: 0,
} as const;

/** The grounds that there are, by the name of their body. */
export const WORLD_GROUNDS: Readonly<Record<string, WorldGround>> = {
  mars: {
    ...{ radius: 3.38952e6, seed: 4, lands: null, plains: 0.006, slopes: 0.075 },
    ...{ craters: 0.22, gullies: 1, layers: 0.8 },
    paint: {
      ...{ dust: [0.36, 0.208, 0.118], sand: [0.135, 0.088, 0.062], scree: [0.24, 0.142, 0.086] },
      ...{ rock: [0.2, 0.122, 0.08], rock2: [0.1, 0.07, 0.056] },
    },
    // Measured by the laser of NASA's Mars Global Surveyor (MOLA), mosaic by the USGS, public domain. The whole planet
    // at 4.6 km, and the Valles Marineris canyons as fine as they were measured, 463 m. The south wall of Ius Chasma, where
    // the ship starts, has a height every 20 m: 28 models that the USGS made from pairs of pictures of NASA's Context
    // Camera (CC0), laid over each other.
    files: [
      {
        ...{ file: 'mars.txt', west: -180 + 180 / 4608, north: 90 - 90 / 2304 },
        ...{ step: 360 / 4608, columns: 4608, rows: 2304, unit: 4 },
      },
      {
        ...{ file: 'valles.txt', west: -105 + 0.5 / 128, north: 1 - 0.5 / 128 },
        ...{ step: 1 / 128, columns: 6400, rows: 2112, unit: 2 },
      },
      {
        ...{ file: 'ius.txt', west: -75.36487214, north: -11.19988845, step: 0.0003374120972 },
        ...{ columns: 2415, rows: 3200, unit: 0.25, edge: 120 },
      },
    ],
  },
  'proxima-b': {
    ...{ radius: 6.6e6, seed: 77, files: [], plains: 0.008, slopes: 0.09 },
    lands: { wide: 4.2e6, high: 3600, crags: 0.3 },
    ranges: { wide: 80_000, high: 5200, share: 0.5 },
    ...{ craters: 0.05, gullies: 1, layers: 0.45 },
    // Dark lava with pale dust on it, and the side that never sees its star is under ice.
    paint: {
      ...{ dust: [0.34, 0.27, 0.2], sand: [0.085, 0.082, 0.085], scree: [0.16, 0.14, 0.125] },
      ...{ rock: [0.12, 0.105, 0.098], rock2: [0.075, 0.07, 0.072] },
      lands: 1,
      ice: { tone: [0.72, 0.77, 0.8], from: 0.3, full: 0.12 },
      // A guess, like all of its ground. Its star gives little of the light that plants live on, so the leaves keep
      // nearly all of it and are almost black.
      forest: {
        ...{ share: 0.62, low: 3000, high: 7000, slopes: [0.34, 0.62], warm: [0.3, 0.6] },
        ...{ roof: [0.03, 0.038, 0.018], tall: 17, glades: [[1.469, 12.241, 230]] },
      },
    },
  },
  'proxima-d': {
    ...{ ...bare, radius: 5.1e6, seed: 12, craters: 0.45 },
    lands: { wide: 3e6, high: 2600, crags: 0.3 },
  },
  moon: {
    ...{ ...bare, radius: 1.7374e6, seed: 3, craters: 0.5 },
    lands: { wide: 1.4e6, high: 2600, crags: 0.1 },
  },
  mercury: {
    ...{ ...bare, radius: 2.4397e6, seed: 9, craters: 0.5 },
    lands: { wide: 1.6e6, high: 2200, crags: 0.2 },
  },
  phobos: {
    ...{ ...bare, radius: 1.1267e4, seed: 5, craters: 0.6, slopes: 0.03 },
    lands: { wide: 1.8e4, high: 1500, crags: 0 },
  },
};

/** The ground of a body of the flight: from the list, or from what the numbers of its world give. */
export const groundFor = (body: {
  id: string;
  world?: { ground: Omit<WorldGround, 'files'> | null };
}): WorldGround | null =>
  WORLD_GROUNDS[body.id] ?? (body.world?.ground ? { files: [], ...body.world.ground } : null);
