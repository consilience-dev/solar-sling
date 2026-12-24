import type { HeightMap } from './grid';

/** What is known of a map before its file is here. */
export type MapHead = Omit<HeightMap, 'heights'>;

/**
 * Heights from their file, once it is inflated: every height is written as what it differs from the one its three
 * neighbours lead to expect, low bytes first and high bytes after them. That is what makes the file small.
 */
export function unpackHeights(bytes: Uint8Array, head: MapHead): HeightMap {
  const { columns, rows } = head;
  const count = columns * rows;
  if (bytes.length !== 2 * count) throw new Error('A height map of another size');
  const heights = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const z = bytes[i]! | (bytes[i + count]! << 8);
    const off = (z >>> 1) ^ -(z & 1);
    const isTop = i < columns;
    const isLeft = i % columns === 0;
    const left = isLeft ? 0 : heights[i - 1]!;
    const above = isTop ? 0 : heights[i - columns]!;
    const both = isTop || isLeft ? 0 : heights[i - columns - 1]!;
    heights[i] = left + above - both + off;
  }
  return { ...head, heights };
}
