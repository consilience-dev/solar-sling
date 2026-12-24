import type { GroundSpec } from './ground';
import type { MapHead } from './unpack';

/** A map that has to be fetched, and where its file is. */
export interface MapFile extends MapHead {
  file: string;
}
export interface WorldGround extends Omit<GroundSpec, 'maps'> {
  files: readonly MapFile[];
}

const bare = { files: [], plains: 0.006, slopes: 0.05, gullies: 0, layers: 0 } as const;

/** The grounds that there are, by the name of their body. */
export const WORLD_GROUNDS: Readonly<Record<string, WorldGround>> = {
  mars: {
    ...{ radius: 3.38952e6, seed: 4, lands: null, plains: 0.006, slopes: 0.075 },
    ...{ craters: 0.22, gullies: 1, layers: 0.8 },
    // Measured by the laser of NASA's Mars Global Surveyor (MOLA), mosaic by the USGS, public domain. The whole planet
    // at 4.6 km, and the Valles Marineris canyons as fine as they were measured, 463 m.
    files: [
      {
        ...{ file: 'mars.bin', west: -180 + 180 / 4608, north: 90 - 90 / 2304 },
        ...{ step: 360 / 4608, columns: 4608, rows: 2304, unit: 4 },
      },
      {
        ...{ file: 'valles.bin', west: -105 + 0.5 / 128, north: 1 - 0.5 / 128 },
        ...{ step: 1 / 128, columns: 6400, rows: 2112, unit: 2 },
      },
    ],
  },
  'proxima-b': {
    ...{ radius: 6.6e6, seed: 77, files: [], plains: 0.008, slopes: 0.09 },
    lands: { wide: 4.2e6, high: 3600, crags: 0.3 },
    ranges: { wide: 80_000, high: 5200, share: 0.5 },
    ...{ craters: 0.05, gullies: 1, layers: 0.45 },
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
  europa: {
    ...{ ...bare, radius: 1.5608e6, seed: 21, craters: 0.04, slopes: 0.03 },
    lands: { wide: 4e5, high: 260, crags: 0.9 },
  },
  phobos: {
    ...{ ...bare, radius: 1.1267e4, seed: 5, craters: 0.6, slopes: 0.03 },
    lands: { wide: 1.8e4, high: 1500, crags: 0 },
  },
};
