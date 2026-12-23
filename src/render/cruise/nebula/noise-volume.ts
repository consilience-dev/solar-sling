import {
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { makeRng } from '@/core/prng';

const TUNING = {
  seed: 0x6e6562,
  size: 64,
  /** Noise cells across the volume for each octave. Whole numbers, so that the volume repeats. */
  cells: [4, 8, 16],
  gain: 0.5,
  /** Standard deviations that fill the 0..1 range on each side of 0.5. */
  spread: 2.6,
};

/** Bytes on the GPU, with its mipmaps: about 1.2 MB, shared by every cloud. */
export const NOISE_BYTES = Math.ceil((TUNING.size ** 3 * 4 * 8) / 7);

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Adds one octave of repeating gradient noise to `out`. */
function addOctave(out: Float32Array, size: number, cells: number, amp: number, rng: Rng): void {
  const grad = new Float32Array(cells ** 3 * 3);
  for (let i = 0; i < grad.length; i += 3) {
    const z = rng.range(-1, 1);
    const a = rng.range(0, 2 * Math.PI);
    const s = Math.sqrt(1 - z * z);
    grad[i] = s * Math.cos(a);
    grad[i + 1] = s * Math.sin(a);
    grad[i + 2] = z;
  }
  const cell = new Int32Array(size);
  const frac = new Float32Array(size);
  const eased = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = ((i + 0.5) / size) * cells;
    cell[i] = Math.floor(x);
    frac[i] = x - cell[i]!;
    eased[i] = fade(frac[i]!);
  }
  const corner = (cx: number, cy: number, cz: number, fx: number, fy: number, fz: number) => {
    const g = 3 * ((cx % cells) + cells * ((cy % cells) + cells * (cz % cells)));
    return grad[g]! * fx + grad[g + 1]! * fy + grad[g + 2]! * fz;
  };
  let k = 0;
  for (let z = 0; z < size; z++) {
    const cz = cell[z]!;
    const fz = frac[z]!;
    for (let y = 0; y < size; y++) {
      const cy = cell[y]!;
      const fy = frac[y]!;
      for (let x = 0; x < size; x++, k++) {
        const cx = cell[x]!;
        const fx = frac[x]!;
        const u = eased[x]!;
        const v = eased[y]!;
        const near0 = corner(cx, cy, cz, fx, fy, fz);
        const near1 = corner(cx, cy + 1, cz, fx, fy - 1, fz);
        const far0 = corner(cx, cy, cz + 1, fx, fy, fz - 1);
        const far1 = corner(cx, cy + 1, cz + 1, fx, fy - 1, fz - 1);
        const a = near0 + u * (corner(cx + 1, cy, cz, fx - 1, fy, fz) - near0);
        const b = near1 + u * (corner(cx + 1, cy + 1, cz, fx - 1, fy - 1, fz) - near1);
        const c = far0 + u * (corner(cx + 1, cy, cz + 1, fx - 1, fy, fz - 1) - far0);
        const d = far1 + u * (corner(cx + 1, cy + 1, cz + 1, fx - 1, fy - 1, fz - 1) - far1);
        const p = a + v * (b - a);
        out[k]! += amp * (p + eased[z]! * (c + v * (d - c) - p));
      }
    }
  }
}

let cached: Uint8Array<ArrayBuffer> | null = null;

/** Four independent repeating noises, one per channel, mean 0.5. Computed once, on first use. */
export function noiseVolumeData(): Uint8Array<ArrayBuffer> {
  if (cached) return cached;
  const { size, cells, gain, spread, seed } = TUNING;
  const data = new Uint8Array(size ** 3 * 4);
  const rng = makeRng(seed);
  for (let channel = 0; channel < 4; channel++) {
    const field = new Float32Array(size ** 3);
    cells.forEach((n, octave) => {
      addOctave(field, size, n, gain ** octave, rng);
    });
    let sum = 0;
    for (const v of field) sum += v * v;
    const scale = 0.5 / (spread * Math.sqrt(sum / field.length));
    for (let i = 0; i < field.length; i++)
      data[i * 4 + channel] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + field[i]! * scale)));
  }
  cached = data;
  return data;
}

export function makeNoiseVolume(): Data3DTexture {
  const { size } = TUNING;
  const texture = new Data3DTexture(noiseVolumeData(), size, size, size);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.wrapR = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
