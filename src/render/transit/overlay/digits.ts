import { DataTexture, LinearFilter, RedFormat, UnsignedByteType } from 'three';

/**
 * Digits and a few letters for in-world numbers and labels, drawn from strokes as a distance field. No font file is needed, the
 * result is the same everywhere, and it stays sharp at any zoom.
 */
export const GLYPHS = '0123456789+-.×<ACDEIKMNORX';

/** Stroke points on a 4 wide by 6 tall grid, origin bottom left. */
const STROKES: Record<string, number[][]> = {
  '0': [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  '1': [[1, 5, 2.4, 6, 2.4, 0]],
  '2': [[0, 5, 1, 6, 3, 6, 4, 5, 4, 3.9, 0, 0.6, 0, 0, 4, 0]],
  '3': [
    [0, 6, 3, 6, 4, 5, 4, 4, 3, 3.1, 1.4, 3.1],
    [3, 3.1, 4, 2.2, 4, 1, 3, 0, 0, 0],
  ],
  '4': [[3, 0, 3, 6, 0, 2, 0, 1.6, 4, 1.6]],
  '5': [[4, 6, 0, 6, 0, 3.4, 3, 3.4, 4, 2.4, 4, 1, 3, 0, 0, 0]],
  '6': [[3.6, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.4, 3, 3.4, 0, 3.4]],
  '7': [[0, 6, 4, 6, 4, 5.2, 1.6, 0]],
  '8': [
    [1, 3.1, 0.2, 4, 0.2, 5, 1, 6, 3, 6, 3.8, 5, 3.8, 4, 3, 3.1, 1, 3.1],
    [1, 3.1, 0, 2.2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2.2, 3, 3.1],
  ],
  '9': [[0.4, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 3.6, 1, 2.6, 4, 2.6]],
  '+': [
    [2, 1.2, 2, 4.8],
    [0.2, 3, 3.8, 3],
  ],
  '-': [[0.2, 3, 3.8, 3]],
  '.': [[2, 0, 2, 0.05]],
  '×': [
    [0.6, 0.8, 3.4, 3.8],
    [0.6, 3.8, 3.4, 0.8],
  ],
  '<': [[3.6, 5, 0.6, 3, 3.6, 1]],
  A: [
    [0, 0, 0, 4, 2, 6, 4, 4, 4, 0],
    [0, 2.2, 4, 2.2],
  ],
  C: [[4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 3, 0, 4, 1]],
  D: [[0, 0, 0, 6, 2.8, 6, 4, 4.8, 4, 1.2, 2.8, 0, 0, 0]],
  E: [
    [4, 6, 0, 6, 0, 0, 4, 0],
    [0, 3.1, 3.2, 3.1],
  ],
  I: [[2, 0, 2, 6]],
  K: [
    [0, 0, 0, 6],
    [4, 6, 0, 2.6],
    [1.4, 3.8, 4, 0],
  ],
  M: [[0, 0, 0, 6, 2, 3.4, 4, 6, 4, 0]],
  N: [[0, 0, 0, 6, 4, 0, 4, 6]],
  O: [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]],
  R: [
    [0, 0, 0, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.8, 0, 2.8],
    [2, 2.8, 4, 0],
  ],
  X: [
    [0, 0, 4, 6],
    [0, 6, 4, 0],
  ],
};

const TUNING = { cellW: 32, cellH: 44, scale: 5.4, spread: 8 };

function segmentDistance(px: number, py: number, s: readonly number[], i: number): number {
  const ax = s[i]!;
  const ay = s[i + 1]!;
  const dx = s[i + 2]! - ax;
  const dy = s[i + 3]! - ay;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** One row of cells. Red = 1 on the stroke centre line, falling to 0 at `spread` texels. */
export function createDigitTexture(): DataTexture {
  const { cellW, cellH, scale, spread } = TUNING;
  const width = cellW * GLYPHS.length;
  const data = new Uint8Array(width * cellH);
  [...GLYPHS].forEach((ch, cell) => {
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const px = (x + 0.5 - cellW / 2) / scale + 2;
        const py = (y + 0.5 - cellH / 2) / scale + 3;
        let d = Number.POSITIVE_INFINITY;
        for (const s of STROKES[ch]!) {
          for (let i = 0; i + 3 < s.length; i += 2) d = Math.min(d, segmentDistance(px, py, s, i));
        }
        data[y * width + cell * cellW + x] = 255 * Math.max(0, 1 - (d * scale) / spread);
      }
    }
  });
  const texture = new DataTexture(data, width, cellH, RedFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
