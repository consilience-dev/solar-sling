import {
  Data3DTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RepeatWrapping,
  RGBAFormat,
} from 'three';
import { makeRng } from '@/core/prng';

const TUNING = {
  seed: 0x776f72,
  size: 64,
  cells: 8,
  /** Brings the values to about -1 to 1. */ gain: 1.7,
};
/** Noise cells across the volume, for the shader. */
export const NOISE_CELLS = TUNING.cells;

/**
 * Repeating gradient noise: its value, and its slope along each axis per cell. One look-up gives both, which is what
 * makes ten layers of ground detail affordable.
 */
export function noiseField(): Float32Array {
  const { size, cells, gain, seed } = TUNING;
  const rng = makeRng(seed);
  const grads = new Float32Array(cells ** 3 * 3);
  for (let i = 0; i < grads.length; i += 3) {
    const z = rng.range(-1, 1);
    const a = rng.range(0, 2 * Math.PI);
    const s = Math.sqrt(1 - z * z);
    grads.set([s * Math.cos(a), s * Math.sin(a), z], i);
  }
  const out = new Float32Array(size ** 3 * 4);
  const cell = new Int32Array(size);
  const part = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = ((i + 0.5) * cells) / size;
    cell[i] = Math.floor(x);
    part[i] = x - cell[i]!;
  }
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const slope = (t: number) => 30 * t * t * (t * (t - 2) + 1);
  let k = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++, k += 4) {
        const at = [part[x]!, part[y]!, part[z]!] as const;
        for (let c = 0; c < 8; c++) {
          const on = [c & 1, (c >> 1) & 1, c >> 2] as const;
          const g =
            3 *
            (((cell[x]! + on[0]) % cells) +
              cells * (((cell[y]! + on[1]) % cells) + cells * ((cell[z]! + on[2]) % cells)));
          let dot = 0;
          const w = [0, 0, 0];
          const dw = [0, 0, 0];
          for (let i = 0; i < 3; i++) {
            dot += grads[g + i]! * (at[i]! - on[i]!);
            w[i] = on[i] ? ease(at[i]!) : 1 - ease(at[i]!);
            dw[i] = on[i] ? slope(at[i]!) : -slope(at[i]!);
          }
          const all = w[0]! * w[1]! * w[2]!;
          out[k]! += gain * all * dot;
          out[k + 1]! += gain * (all * grads[g]! + dw[0]! * w[1]! * w[2]! * dot);
          out[k + 2]! += gain * (all * grads[g + 1]! + w[0]! * dw[1]! * w[2]! * dot);
          out[k + 3]! += gain * (all * grads[g + 2]! + w[0]! * w[1]! * dw[2]! * dot);
        }
      }
  return out;
}

export function makeWorldNoise(): Data3DTexture {
  const { size } = TUNING;
  const texture = new Data3DTexture(
    Uint16Array.from(noiseField(), (x) => DataUtils.toHalfFloat(x)),
    size,
    size,
    size,
  );
  texture.format = RGBAFormat;
  texture.type = HalfFloatType;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
