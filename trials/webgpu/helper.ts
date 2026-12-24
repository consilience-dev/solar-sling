import { buildTile, Ground, type GroundSpec, type PaintSpec, type TileId } from '@/sim/ground';
import { heightPatch } from './place';
import { DUST_NOISE, makeNoise, makeStuff } from './stuff';

/** Works in the background, so that no frame waits: pieces of ground, the materials and the height picture. */
export type ToHelper =
  | { type: 'ground'; spec: GroundSpec; paint: PaintSpec; sun: readonly number[] }
  | { type: 'build'; key: string; id: TileId }
  | { type: 'stuff' }
  | { type: 'patch' };

let known: { ground: Ground; paint: PaintSpec; sun: readonly number[] } | null = null;
const scope = self as unknown as {
  onmessage: (event: MessageEvent<ToHelper>) => void;
  postMessage(message: unknown, handedOver: ArrayBuffer[]): void;
};

scope.onmessage = ({ data }) => {
  if (data.type === 'ground')
    known = { ground: new Ground(data.spec), paint: data.paint, sun: data.sun };
  else if (data.type === 'stuff') {
    const stuff = makeStuff();
    const noise = makeNoise(DUST_NOISE);
    scope.postMessage({ stuff, noise }, [stuff.buffer, noise.buffer]);
  } else if (data.type === 'patch') {
    const patch = heightPatch(known!.ground);
    scope.postMessage({ patch }, [patch.buffer]);
  } else {
    const tile = buildTile(known!.ground, known!.paint, data.id, known!.sun);
    const { place, toParent, normal, parentNormal, tone, parentTone } = tile;
    const lists = [place, toParent, normal, parentNormal, tone, parentTone];
    scope.postMessage(
      { key: data.key, tile },
      lists.map((l) => l.buffer as ArrayBuffer),
    );
  }
};
