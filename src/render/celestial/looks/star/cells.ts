import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { makeRng } from '@/core/prng';

const TUNING = { seed: 0x63656c, size: 64, cells: 7 };
/** Cells across the volume, for the shader. */
export const CELLS_ACROSS = TUNING.cells;

/**
 * Repeating cells of boiling gas, baked once: how far a place is from the lane round its cell (r), from the middle of the
 * cell (g), and how hot that cell is (b).
 */
export function cellPixels(): Uint8Array<ArrayBuffer> {
  const { seed, size, cells } = TUNING;
  const rng = makeRng(seed);
  const points = Array.from({ length: cells ** 3 }, () => [
    rng.float(),
    rng.float(),
    rng.float(),
    rng.float(),
  ]);
  const out = new Uint8Array(size ** 3 * 4);
  const wrap = (i: number) => (i + cells) % cells;
  let k = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++, k += 4) {
        const at = [x, y, z].map((v) => ((v + 0.5) * cells) / size);
        const cell = at.map(Math.floor);
        let [first, second, heat] = [9, 9, 0];
        for (let n = 0; n < 27; n++) {
          const to = [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9)].map(
            (v, i) => cell[i]! + v - 1,
          );
          const p = points[wrap(to[0]!) + cells * (wrap(to[1]!) + cells * wrap(to[2]!))]!;
          const far = Math.hypot(...to.map((v, i) => v + p[i]! - at[i]!));
          if (far < first) [second, first, heat] = [first, far, p[3]!];
          else if (far < second) second = far;
        }
        out[k] = Math.min(255, (second - first) * 255);
        out[k + 1] = Math.min(255, first * 200);
        out[k + 2] = heat * 255;
        out[k + 3] = 255;
      }
  return out;
}

let texture: Data3DTexture | null = null;
let users = 0;

export function borrowCells(): Data3DTexture {
  users++;
  if (texture) return texture;
  const { size } = TUNING;
  texture = new Data3DTexture(cellPixels(), size, size, size);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function returnCells(): void {
  if (--users > 0) return;
  texture?.dispose();
  texture = null;
}
