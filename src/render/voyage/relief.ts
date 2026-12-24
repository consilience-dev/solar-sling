import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGFormat,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { ground } from '@/sim';

/**
 * The slopes of the measured maps as pictures. A piece of ground knows its own slope only at its points, which from high
 * up lie many pixels apart. The pictures give every pixel in between what the points leave out.
 */
export const RELIEF = {
  /** So many maps at most, the whole planet first. The shader has a picture for each. */
  most: 3,
  /** The steepest slopes, east or north, that the pictures of the wide map and of the finer ones can hold, m to the m. */
  steepest: [0.4, 0.9, 1.3] as const,
  /** Points this many steps apart show what a map holds at that size: how much wider than its step a point sees. */
  blur: 1.5,
};

const DEG = 180 / Math.PI;

/** The slope to the east and to the north at every height of a map, two bytes each. */
export function slopesOf(m: ground.HeightMap, radius: number, steepest: number): Uint8Array {
  const { columns, rows, heights, unit } = m;
  const out = new Uint8Array(2 * columns * rows);
  const isAround = columns * m.step > 359.9;
  const k = unit / ((2 * m.step * radius) / DEG);
  // A little noise before rounding, so that level ground shows no terraces.
  let seed = 1;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const byte = (s: number) =>
    Math.max(0, Math.min(255, Math.floor((0.5 + s / (2 * steepest)) * 255 + noise())));
  for (let j = 0, n = 0; j < rows; j++) {
    const level = Math.max(0.02, Math.cos((m.north - j * m.step) / DEG));
    const above = Math.max(0, j - 1) * columns;
    const below = Math.min(rows - 1, j + 1) * columns;
    for (let i = 0; i < columns; i++, n += 2) {
      const west = i > 0 ? i - 1 : isAround ? columns - 1 : 0;
      const east = i < columns - 1 ? i + 1 : isAround ? 0 : i;
      const row = j * columns;
      out[n] = byte(((heights[row + east]! - heights[row + west]!) * k) / level);
      out[n + 1] = byte((heights[above + i]! - heights[below + i]!) * k);
    }
  }
  return out;
}

interface Layer {
  map: ground.HeightMap;
  picture: DataTexture;
}

/** The pictures of one planet, and what its ground's shader has to know of them. */
export class Relief {
  private readonly layers: Layer[];
  readonly uniforms: Record<string, { value: unknown }>;

  constructor(maps: readonly ground.HeightMap[], radius: number) {
    const { most, steepest } = RELIEF;
    this.layers = maps.slice(0, most).map((map, i) => {
      const { columns, rows } = map;
      const data = slopesOf(map, radius, steepest[i]!);
      const picture = new DataTexture(data, columns, rows, RGFormat);
      picture.minFilter = LinearMipmapLinearFilter;
      picture.magFilter = LinearFilter;
      picture.generateMipmaps = true;
      picture.unpackAlignment = 1;
      if (columns * map.step > 359.9) picture.wrapS = RepeatWrapping;
      picture.needsUpdate = true;
      return { map, picture };
    });
    this.uniforms = {
      // Turns of longitude and latitude into shares of the picture.
      uReliefScale: {
        value: this.layers.map(
          ({ map }) => new Vector2(DEG / map.step / map.columns, -DEG / map.step / map.rows),
        ),
      },
      // Its size in steps, over how many of them it fades in, and the steepest slope.
      uReliefSize: {
        value: this.layers.map(
          ({ map }, i) => new Vector4(map.columns, map.rows, map.edge ?? 14, steepest[i]!),
        ),
      },
      uReliefStep: { value: this.layers.map(({ map }) => (map.step / DEG) * radius) },
      uReliefAt: { value: this.layers.map(() => new Vector2()) },
      uTileEast: { value: new Vector3() },
      uTileOut: { value: new Vector3() },
      uTileFlat: { value: new Vector2() },
    };
    this.layers.forEach(({ picture }, i) => {
      this.uniforms[`uRelief${i}`] = { value: picture };
    });
  }

  get count(): number {
    return this.layers.length;
  }

  /** Where the middle of a piece lies on the pictures. In doubles, since a step of the finest is a 180,000th of a turn. */
  spotOf(middle: readonly [number, number, number]): ReliefSpot {
    const [x, y, z] = middle;
    const flat = Math.max(1, Math.hypot(x, z));
    const longitude = Math.atan2(x, z) * DEG;
    const latitude = Math.atan2(y, flat) * DEG;
    return {
      at: this.layers.map(
        ({ map }) =>
          new Vector2(
            ((longitude - map.west) / map.step + 0.5) / map.columns,
            ((map.north - latitude) / map.step + 0.5) / map.rows,
          ),
      ),
      east: new Vector3(z / flat, 0, -x / flat),
      out: new Vector3(x / flat, 0, z / flat),
      flat: new Vector2(flat, y),
    };
  }

  set(spot: ReliefSpot): void {
    const { uReliefAt, uTileEast, uTileOut, uTileFlat } = this.uniforms;
    (uReliefAt!.value as Vector2[]).forEach((v, i) => {
      v.copy(spot.at[i]!);
    });
    (uTileEast!.value as Vector3).copy(spot.east);
    (uTileOut!.value as Vector3).copy(spot.out);
    (uTileFlat!.value as Vector2).copy(spot.flat);
  }

  dispose(): void {
    for (const { picture } of this.layers) picture.dispose();
  }
}

export interface ReliefSpot {
  at: Vector2[];
  east: Vector3;
  out: Vector3;
  /** m from the planet's axis, and over its equator. */
  flat: Vector2;
}
