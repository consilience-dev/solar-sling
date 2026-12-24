import {
  buildTile,
  Ground,
  type GroundSpec,
  growGrove,
  type PaintSpec,
  type TileId,
} from '@/sim/ground';

/** A helper in the background: it builds pieces of ground, one after another, and never holds up a frame. */

export type ToHelper =
  | { type: 'ground'; body: string; spec: GroundSpec; paint: PaintSpec; sun: readonly number[] }
  | { type: 'build'; body: string; key: string; id: TileId; isGrove?: boolean };

const known = new Map<string, { ground: Ground; paint: PaintSpec; sun: readonly number[] }>();
const scope = self as unknown as {
  onmessage: (event: MessageEvent<ToHelper>) => void;
  postMessage(message: unknown, handedOver: ArrayBuffer[]): void;
};

scope.onmessage = ({ data }) => {
  if (data.type === 'ground') {
    const { body, spec, paint, sun } = data;
    known.set(body, { ground: new Ground(spec), paint, sun });
    return;
  }
  const { body, key, id } = data;
  const planet = known.get(body)!;
  if (data.isGrove && planet.paint.forest) {
    const grove = growGrove(planet.ground, planet.paint.forest, id, planet.sun);
    const { place, nature } = grove;
    scope.postMessage({ body, key, grove }, [
      place.buffer as ArrayBuffer,
      nature.buffer as ArrayBuffer,
    ]);
    return;
  }
  const tile = buildTile(planet.ground, planet.paint, id, planet.sun);
  const { place, toParent, normal, parentNormal, tone, parentTone, cover } = tile;
  const lists = [place, toParent, normal, parentNormal, tone, parentTone, cover];
  scope.postMessage(
    { body, key, tile },
    lists.map((l) => l.buffer as ArrayBuffer),
  );
};
