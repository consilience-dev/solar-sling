import {
  Data3DTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';

/**
 * Smooth noise and its slope, worked out once into a block of numbers that repeats. A shader looks it up with one read
 * where the sums of `noise.glsl` take a few hundred steps. Fine grain fades by itself: the graphics card averages it.
 */
const TUNING = {
  /** Cells before it repeats, and how many places of each cell are kept. `volume.glsl` knows both. */
  cells: 32,
  each: 4,
};

/** A direction for each corner of the cells, from its number. */
function corner(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return h ^ (h >>> 16);
}

export function noiseVolume(): Data3DTexture {
  const { cells, each } = TUNING;
  const size = cells * each;
  const data = new Uint16Array(size ** 3 * 4);
  const slopes = new Float32Array(cells ** 3 * 3);
  for (let i = 0; i < cells ** 3; i++)
    for (let k = 0; k < 3; k++) slopes[i * 3 + k] = (corner(i, k + 1, 7) >>> 0) / 2147483648 - 1;
  const fade = Array.from({ length: each }, (_, i) => {
    const w = i / each;
    return [w, w * w * w * (w * (w * 6 - 15) + 10), 30 * w * w * (w * (w - 2) + 1)] as const;
  });
  const v = new Float32Array(8);
  const g = new Float32Array(24);
  const half = DataUtils.toHalfFloat;
  for (let cz = 0; cz < cells; cz++)
    for (let cy = 0; cy < cells; cy++)
      for (let cx = 0; cx < cells; cx++) {
        for (let c = 0; c < 8; c++) {
          const [x, y, z] = [
            (cx + (c & 1)) % cells,
            (cy + ((c >> 1) & 1)) % cells,
            (cz + (c >> 2)) % cells,
          ];
          const at = (x + cells * (y + cells * z)) * 3;
          g[c * 3] = slopes[at]!;
          g[c * 3 + 1] = slopes[at + 1]!;
          g[c * 3 + 2] = slopes[at + 2]!;
        }
        for (let k = 0; k < each; k++)
          for (let j = 0; j < each; j++)
            for (let i = 0; i < each; i++) {
              const [wx, ux, dx] = fade[i]!;
              const [wy, uy, dy] = fade[j]!;
              const [wz, uz, dz] = fade[k]!;
              for (let c = 0; c < 8; c++)
                v[c] =
                  g[c * 3]! * (wx - (c & 1)) +
                  g[c * 3 + 1]! * (wy - ((c >> 1) & 1)) +
                  g[c * 3 + 2]! * (wz - (c >> 2));
              let [value, sx, sy, sz] = [0, 0, 0, 0];
              for (let c = 0; c < 8; c++) {
                const [ax, ay, az] = [c & 1, (c >> 1) & 1, c >> 2];
                const [px, py, pz] = [ax ? ux : 1 - ux, ay ? uy : 1 - uy, az ? uz : 1 - uz];
                const w = px * py * pz;
                value += w * v[c]!;
                sx += w * g[c * 3]! + (ax ? dx : -dx) * py * pz * v[c]!;
                sy += w * g[c * 3 + 1]! + (ay ? dy : -dy) * px * pz * v[c]!;
                sz += w * g[c * 3 + 2]! + (az ? dz : -dz) * px * py * v[c]!;
              }
              const at = 4 * (cx * each + i + size * (cy * each + j + size * (cz * each + k)));
              data[at] = half(sx);
              data[at + 1] = half(sy);
              data[at + 2] = half(sz);
              data[at + 3] = half(value);
            }
      }
  const texture = new Data3DTexture(data, size, size, size);
  Object.assign(texture, {
    ...{ format: RGBAFormat, type: HalfFloatType, generateMipmaps: true },
    ...{ minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter },
    ...{ wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping },
    needsUpdate: true,
  });
  return texture;
}

/** One block for all that is drawn with it, given back when the last of them goes. */
let shared: Data3DTexture | null = null;
let users = 0;

export function borrowVolume(): Data3DTexture {
  shared ??= noiseVolume();
  users++;
  return shared;
}

export function returnVolume(): void {
  if (--users > 0) return;
  shared?.dispose();
  shared = null;
}
