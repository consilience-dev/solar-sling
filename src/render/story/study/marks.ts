import { DataTexture, LinearFilter, RedFormat, UnsignedByteType } from 'three';

/** The words on a hull, as a picture that tells how far each place is from a letter's edge, so that they stay sharp. */
const LETTERS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  T: [
    [0, 1, 1, 1],
    [0.5, 1, 0.5, 0],
  ],
  I: [[0.5, 1, 0.5, 0]],
  A: [
    [0, 0, 0.36, 1],
    [0.36, 1, 0.64, 1],
    [0.64, 1, 1, 0],
    [0.16, 0.34, 0.84, 0.34],
  ],
  N: [
    [0, 0, 0, 1],
    [0, 1, 1, 0],
    [1, 0, 1, 1],
  ],
  B: [
    [0, 0, 0, 1],
    [0, 1, 0.85, 1],
    [0.85, 1, 0.85, 0.52],
    [0, 0.52, 1, 0.52],
    [1, 0.52, 1, 0],
    [1, 0, 0, 0],
  ],
  Y: [
    [0, 1, 0.5, 0.48],
    [1, 1, 0.5, 0.48],
    [0.5, 0.48, 0.5, 0],
  ],
  1: [
    [0.2, 0.82, 0.5, 1],
    [0.5, 1, 0.5, 0],
  ],
};
/** Each word has a row, five times as wide as it is high. */
const ROWS = ['TITAN', 'BAY 1'];
const TUNING = {
  ...{ wide: 640, high: 128 },
  /** In shares of a row's height: a letter's height and width, the room between two, and how thick its strokes are. */
  ...{ tall: 0.62, broad: 0.5, apart: 0.27, stroke: 0.075 },
} as const;

export function marks(): DataTexture {
  const { wide, high, tall, broad, apart, stroke } = TUNING;
  const data = new Uint8Array(wide * high * ROWS.length);
  ROWS.forEach((word, row) => {
    const width = (c: string) => (c === 'I' || c === '1' ? 0.16 : c === ' ' ? 0.2 : broad);
    const all = [...word];
    const long = all.reduce((s, c) => s + width(c) + apart, -apart);
    const lines: number[][] = [];
    let x = -long / 2;
    for (const c of all) {
      const w = width(c);
      const px = (u: number) => (w === broad ? x + u * w : x + w / 2 + (u - 0.5) * broad);
      for (const [a, b, d, e] of LETTERS[c] ?? [])
        lines.push([px(a), (b - 0.5) * tall, px(d), (e - 0.5) * tall]);
      x += w + apart;
    }
    for (let j = 0; j < high; j++)
      for (let i = 0; i < wide; i++) {
        const [u, v] = [((i + 0.5) / wide - 0.5) * 5, 0.5 - (j + 0.5) / high];
        let far = 1e3;
        for (const [ax, ay, bx, by] of lines as [number, number, number, number][]) {
          const [dx, dy] = [bx - ax, by - ay];
          const k = Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)));
          // Square pens, so that corners stay hard.
          far = Math.min(far, Math.max(Math.abs(u - ax - k * dx), Math.abs(v - ay - k * dy)));
        }
        const inside = stroke - far;
        data[(row * high + j) * wide + i] = Math.min(255, Math.max(0, (0.5 + inside * 2) * 255));
      }
  });
  const t = new DataTexture(data, wide, high * ROWS.length, RedFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
