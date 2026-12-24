import type { HeightMap } from '@/sim/ground';
import { PLACE } from './place';

/**
 * The measured heights as a picture of slopes, so that the light from orbit is worked out for every dot of the screen
 * and not only at the points of a piece, which lie some ten dots apart there.
 */
export interface Relief {
  data: Uint8Array<ArrayBuffer>;
  columns: number;
  rows: number;
}

/** A slope as a byte. The root keeps small slopes, which the low sun shows, apart. */
const byte = (slope: number) =>
  Math.round(127.5 + 127.5 * Math.sign(slope) * Math.sqrt(Math.min(1, Math.abs(slope))));

/** Two bytes to the dot: up to the east and up to the north, as a rise over a run. */
export function makeRelief(map: HeightMap): Relief {
  const { heights, columns, rows, step, north, unit } = map;
  const isRound = columns * step > 359.9;
  const data = new Uint8Array(2 * columns * rows);
  const perDegree = (PLACE.radius * Math.PI) / 180;
  for (let j = 0, n = 0; j < rows; j++) {
    const latitude = ((north - j * step) * Math.PI) / 180;
    const wide = 2 * step * perDegree * Math.max(0.02, Math.cos(latitude));
    const [above, below] = [Math.max(0, j - 1), Math.min(rows - 1, j + 1)];
    const high = (below - above) * step * perDegree;
    for (let i = 0; i < columns; i++, n++) {
      const left = i > 0 ? i - 1 : isRound ? columns - 1 : 0;
      const right = i < columns - 1 ? i + 1 : isRound ? 0 : columns - 1;
      const east = heights[j * columns + right]! - heights[j * columns + left]!;
      const up = heights[above * columns + i]! - heights[below * columns + i]!;
      data[2 * n] = byte((east * unit) / wide);
      data[2 * n + 1] = byte((up * unit) / high);
    }
  }
  return { data, columns, rows };
}
