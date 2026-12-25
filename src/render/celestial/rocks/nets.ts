import { BufferAttribute, BufferGeometry, InstancedBufferGeometry } from 'three';

/** The nets that rocks are drawn with, from fine to coarse, and which of them a rock needs. */

/** Parts along one side of a face of the coarsest net. */
const COARSEST = 4;

export function levelsOf(fine: number): number {
  return Math.round(Math.log2(fine / COARSEST)) + 1;
}

/** Six faces of `parts` squares each way, or one. A corner is its place on the net and its face. */
export function net(parts: number, faces = 6): BufferGeometry {
  const side = parts + 1;
  const at = new Int16Array(faces * side * side * 3);
  const index = new Uint32Array(faces * parts * parts * 6);
  let [a, t] = [0, 0];
  for (let face = 0; face < faces; face++) {
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        at[a++] = x;
        at[a++] = y;
        at[a++] = face;
      }
    const first = face * side * side;
    for (let y = 0; y < parts; y++)
      for (let x = 0; x < parts; x++) {
        const c = first + y * side + x;
        // Every square is cut the same way, so that each net lies on the next coarser one.
        index.set([c, c + 1, c + side + 1, c, c + side + 1, c + side], t);
        t += 6;
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(at, 3));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}

export function crowdOf(one: BufferGeometry): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setIndex(one.getIndex());
  g.setAttribute('position', one.getAttribute('position'));
  return g;
}

export interface Fineness {
  level: number;
  /** How far on the way to the next coarser net, 0 to 1. */
  on: number;
}

/**
 * The net for a rock that is `across` pixels from its middle to its edge, when a side of a square may be `side` pixels.
 * Level 0 is the finest. The way from one net to the next is gone smoothly, and ends where the next one starts.
 */
export function finenessOf(across: number, side: number, fine: number, out: Fineness): Fineness {
  const last = levelsOf(fine) - 1;
  const parts = (across * Math.PI * 0.5) / side;
  const at = Math.log2(fine / Math.max(parts, 1e-6));
  if (at <= 0) {
    out.level = 0;
    out.on = 0;
  } else if (at >= last) {
    out.level = last;
    out.on = 0;
  } else {
    out.level = Math.floor(at);
    out.on = at - out.level;
  }
  return out;
}
