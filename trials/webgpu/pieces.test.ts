import { PerspectiveCamera } from 'three/webgpu';
import { expect, it } from 'vitest';
import { directionOf, TILE, type TileData, tileCell } from '@/sim/ground';
import { PIECES, Pieces, POINTS } from './pieces';
import { PLACE, toPlanet, type Vec } from './place';

/** A piece of a smooth ball. Only its place counts here. */
function plain({ face, level, x, y }: { face: number; level: number; x: number; y: number }) {
  const wide = 2 / 2 ** level;
  const middle: Vec = [0, 0, 0];
  directionOf(face, (x + 0.5) * wide - 1, (y + 0.5) * wide - 1, middle);
  for (let k = 0; k < 3; k++) middle[k]! *= PLACE.radius;
  const reach = tileCell(PLACE.radius, level) * TILE.steps * 0.75;
  const zeros = () => new Float32Array(3 * POINTS);
  const bytes = () => new Int8Array(4 * POINTS);
  return {
    ...{ face, level, x, y, middle, reach, low: 0, high: 0 },
    ...{ place: zeros(), toParent: zeros(), normal: bytes(), parentNormal: bytes() },
    ...{ tone: bytes(), parentTone: bytes() },
  } as unknown as TileData;
}

it('has the ground before the eye whole on a low, fast flight, and swaps no piece back and forth', () => {
  const pieces = new Pieces(PIECES.keep);
  // Looks north, along the flight.
  const camera = new PerspectiveCamera(52, 2, 0.4, 4e7);
  camera.updateMatrixWorld(true);
  const seen = new Map<string, number>();
  let [short, frames, back] = [0, 0, 0];
  const fast = 60;
  const step = (time: number, most: number) => {
    const at = (t: number) => toPlanet([0, 15, -fast * t]);
    pieces.update(at(time), at(time + 2.5), camera, time);
    for (const { key } of pieces.show) {
      if ((seen.get(key) ?? time) < time - 0.06) back++;
      seen.set(key, time);
    }
    for (const { key, id } of pieces.wanted().slice(0, most)) pieces.add(key, plain(id));
  };
  for (let i = 0; i < 60; i++) step(0, 60);
  for (let i = 1; i <= 160; i++) {
    step(i / 20, 5);
    frames++;
    if (pieces.missing > 0) short++;
  }
  expect(short / frames).toBeLessThan(0.1);
  expect(back).toBe(0);
});
