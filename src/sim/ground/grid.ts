/** Measured heights on a map with even steps of longitude and latitude. */
export interface HeightMap {
  /** Degrees: the middle of the first column, the middle of the first row (the northernmost), and from one to the next. */
  readonly west: number;
  readonly north: number;
  readonly step: number;
  readonly columns: number;
  readonly rows: number;
  /** Row by row, in units of `unit` metres. */
  readonly heights: Int16Array;
  readonly unit: number;
  /** Over how many of its steps a finer map fades in from its edge. */
  readonly edge?: number;
}

/** The same map at half its size, for whoever asks from far away: each height is the mean of four. */
export function halved(m: HeightMap): HeightMap {
  const columns = m.columns >> 1;
  const rows = m.rows >> 1;
  const heights = new Int16Array(columns * rows);
  for (let j = 0, n = 0; j < rows; j++)
    for (let i = 0; i < columns; i++, n++) {
      const a = 2 * (j * m.columns + i);
      const b = a + m.columns;
      const sum = m.heights[a]! + m.heights[a + 1]! + m.heights[b]! + m.heights[b + 1]!;
      heights[n] = Math.round(sum / 4);
    }
  const { west, north, step, unit } = m;
  return {
    ...{ west: west + step / 2, north: north - step / 2, step: 2 * step },
    ...{ columns, rows, heights, unit },
  };
}

export const isAround = (m: HeightMap): boolean => m.columns * m.step > 359.9;

/** How far inside the map a place is, in steps. Below 0 it is outside. */
export function insideBy(m: HeightMap, longitude: number, latitude: number): number {
  const row = (m.north - latitude) / m.step;
  const down = Math.min(row, m.rows - 1 - row);
  if (isAround(m)) return down + 2;
  const column = (longitude - m.west) / m.step;
  return Math.min(down, column, m.columns - 1 - column) - 2;
}

/**
 * The height at a place, m, and its slope to the east and to the north, m for each degree. A cubic goes through the
 * points, because straight lines between them would show as creases in the light.
 */
export function heightOn(
  m: HeightMap,
  longitude: number,
  latitude: number,
  out: { h: number; east: number; north: number },
): void {
  const { columns, rows, heights, step, unit } = m;
  const x = (longitude - m.west) / step;
  const y = (m.north - latitude) / step;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = x - ix;
  const v = y - iy;
  const around = isAround(m);
  // The weights of the four points along each side, and their slopes: a B-spline, which has no creases at all.
  const u1 = 1 - u;
  const v1 = 1 - v;
  const a0 = (u1 * u1 * u1) / 6;
  const a1 = (4 - 3 * u * u * (2 - u)) / 6;
  const a3 = (u * u * u) / 6;
  const a2 = 1 - a0 - a1 - a3;
  const da0 = (-u1 * u1) / 2;
  const da1 = (3 * u * u - 4 * u) / 2;
  const da3 = (u * u) / 2;
  const da2 = -da0 - da1 - da3;
  const b0 = (v1 * v1 * v1) / 6;
  const b1 = (4 - 3 * v * v * (2 - v)) / 6;
  const b3 = (v * v * v) / 6;
  const b2 = 1 - b0 - b1 - b3;
  const db0 = (-v1 * v1) / 2;
  const db1 = (3 * v * v - 4 * v) / 2;
  const db3 = (v * v) / 2;
  const db2 = -db0 - db1 - db3;
  let h = 0;
  let sx = 0;
  let sy = 0;
  for (let j = 0; j < 4; j++) {
    const row = Math.min(rows - 1, Math.max(0, iy + j - 1)) * columns;
    let p0 = ix - 1;
    let p1 = ix;
    let p2 = ix + 1;
    let p3 = ix + 2;
    if (around) {
      p0 = ((p0 % columns) + columns) % columns;
      p1 = ((p1 % columns) + columns) % columns;
      p2 = ((p2 % columns) + columns) % columns;
      p3 = ((p3 % columns) + columns) % columns;
    } else {
      p0 = Math.min(columns - 1, Math.max(0, p0));
      p1 = Math.min(columns - 1, Math.max(0, p1));
      p2 = Math.min(columns - 1, Math.max(0, p2));
      p3 = Math.min(columns - 1, Math.max(0, p3));
    }
    const h0 = heights[row + p0]!;
    const h1 = heights[row + p1]!;
    const h2 = heights[row + p2]!;
    const h3 = heights[row + p3]!;
    const line = h0 * a0 + h1 * a1 + h2 * a2 + h3 * a3;
    const b = j === 0 ? b0 : j === 1 ? b1 : j === 2 ? b2 : b3;
    const db = j === 0 ? db0 : j === 1 ? db1 : j === 2 ? db2 : db3;
    h += line * b;
    sx += (h0 * da0 + h1 * da1 + h2 * da2 + h3 * da3) * b;
    sy += line * db;
  }
  out.h = h * unit;
  out.east = (sx * unit) / step;
  out.north = (-sy * unit) / step;
}
