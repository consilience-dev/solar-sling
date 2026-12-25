import { type PerspectiveCamera, Vector3 } from 'three';
import type { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import { Glyph, type Marks } from '../cruise/marks';

/** Where a sling thrown now would grip gas that moves. */
export interface ThrowAhead {
  x: number;
  y: number;
  z: number;
  /** How the gas moves there, cu/s. */
  gas: momentum.Dir;
  /** 1 if it comes straight at the ship, which gains the most by it, and -1 if it runs away with it. */
  gives: number;
}

const TUNING = {
  /** The place itself: a turning swirl, px, and how fast it winds, rad/s. */
  swirl: { px: 36, winds: 5, gain: 1.2, alpha: 0.9 },
  /** Arrows that go by it as the gas does: how many, over what length, px, and how fast at 100 cu/s, px/s.
   * They keep so far from the swirl, px. */
  arrows: { count: 4, long: 230, px: 30, speed: 150, gain: 2.4, clear: 34 },
  /** From this share on it is a gain, and below the opposite a loss. */
  counts: 0.25,
};

const way = new Vector3();
const axis = new Vector3();

/**
 * Draws it at its place in the picture, or at the edge on its side: the gas beside a fast ship is seldom in view. The
 * arrows move as that gas would be seen to: what comes at the ship runs outward.
 */
export function drawThrow(
  marks: Marks,
  { gas, gives }: Readonly<ThrowAhead>,
  at: Readonly<{ x: number; y: number }>,
  camera: PerspectiveCamera,
  time: number,
): void {
  const { swirl, arrows, counts } = TUNING;
  const color =
    gives > counts ? GAME_COLORS.gain : gives < -counts ? GAME_COLORS.loss : GAME_COLORS.anchor;
  way.set(gas[0], gas[1], -gas[2]);
  const speed = way.length();
  const on = (column: number): number =>
    way.dot(axis.setFromMatrixColumn(camera.matrixWorld, column)) / speed;
  // The third axis of a camera points back at the pilot.
  const nearer = on(2);
  const far = Math.hypot(at.x, at.y) || 1;
  const x = on(0) + (nearer * at.x) / far;
  const y = on(1) + (nearer * at.y) / far;
  const long = Math.hypot(x, y) || 1;
  const { px, winds, gain, alpha } = swirl;
  marks.screenGlyph(Glyph.Swirl, at.x, at.y, px, color, gain, alpha, 1, -time * winds);
  const lean = Math.atan2(-x, y);
  for (let i = 0; i < arrows.count; i++) {
    const run = (i / arrows.count + (time * arrows.speed * speed) / (100 * arrows.long)) % 1;
    const off = (run - 0.5) * arrows.long;
    const shown =
      Math.sin(Math.PI * run) * Math.min(1, Math.max(0, Math.abs(off) / arrows.clear - 0.5));
    marks.screenGlyph(
      Glyph.Arrow,
      ...([at.x + (x / long) * off, at.y + (y / long) * off] as const),
      ...([arrows.px, color, arrows.gain, shown, 1, lean] as const),
    );
  }
}
