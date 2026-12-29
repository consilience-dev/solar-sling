import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';

/** Reads a ship as `tools/ships/export.py` writes it: a header, then for each part its corners, normals, colours and faces. */
interface Part {
  verts: number;
  count: number;
  wide: boolean;
  p: number;
  n: number;
  i: number;
  c?: number;
}
export interface ShipFile {
  /** Corners are stored as shares of this many metres. */
  reach: number;
  /** The shape was drawn this many times smaller. Its seams are worked out in the size it was drawn in. */
  scale: number;
  /** For the engine on the right: x, y, z of its mouth, how wide and how high its fire is, and z of the fire inside. */
  nozzles: [number, number, number, number, number, number][];
  /** Height of the ground under its legs. */
  ground: number;
  parts: Record<PartName, Part>;
}
export type PartName = 'hull' | 'glass' | 'mid' | 'far' | 'room' | 'pilot' | 'engine' | 'legs';

export function readShip(file: ArrayBuffer): {
  head: ShipFile;
  geometry: Record<PartName, BufferGeometry>;
} {
  const size = new DataView(file).getUint32(0, true);
  const head: ShipFile = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size)));
  const from = 4 + size;
  const geometry = {} as Record<PartName, BufferGeometry>;
  for (const [name, part] of Object.entries(head.parts) as [PartName, Part][]) {
    const g = new BufferGeometry();
    const four = (at: number) =>
      new BufferAttribute(new Int16Array(file, from + at, part.verts * 4), 4, true);
    g.setAttribute('position', four(part.p));
    g.setAttribute('normal', four(part.n));
    if (part.c !== undefined)
      g.setAttribute(
        'aPaint',
        new BufferAttribute(new Uint8Array(file, from + part.c, part.verts * 4), 4, true),
      );
    const Faces = part.wide ? Uint32Array : Uint16Array;
    g.setIndex(new BufferAttribute(new Faces(file, from + part.i, part.count), 1));
    g.boundingSphere = new Sphere(new Vector3(), Math.sqrt(3));
    geometry[name] = g;
  }
  return { head, geometry };
}

/** The bytes of a file that the build has put into the page. */
export function bytesOf(dataUrl: string): ArrayBuffer {
  const text = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out.buffer;
}
