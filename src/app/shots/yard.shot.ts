import { YARD } from '@/gen/light/yard';
import { defaultQuality } from '@/render/core/quality';
import { openYard, type YardMoment } from '@/render/light';
import type { ShotDef } from '@/render/shots/types';
import { light } from '@/sim';

const TUNING = {
  /** Frames before the picture, so that the camera and the eye have settled. */
  lead: 40,
  dt: 1 / 60,
  /** The way of the ship here, beside the planet and level with the gates: a unit vector. */
  way: [0, 0, 1] as const,
  /** Beside the planet, cu. */
  x: 169,
  y: 149,
};

/** From one line past the planet: `z` cu beyond it, at a level. No words and no marks. */
const still = (id: string, z: number, level: number, more: Partial<YardMoment> = {}): ShotDef => ({
  id: `yard-${id}-level-${level}`,
  expect: { minLuma: 0.005, maxLuma: 0.8, minCoverage: 0.05, maxClipped: 0.2 },
  async setup(shot) {
    const { game, view } = await openYard(shot.canvas, defaultQuality('high'), shot.renderer);
    game.resize(shot.width, shot.height, 1);
    view.load(YARD);
    const { x, y, way, lead, dt } = TUNING;
    // Never quite at rest, so that there is a way to look along.
    const u = Math.max(1e-3, light.properOf(level));
    const now: YardMoment = {
      ...{ x, y, z, ux: way[0] * u, uy: way[1] * u, uz: way[2] * u },
      ...{ nose: way, up: [0, 1, 0], thrust: 0, reverse: 0, next: 3 },
      ...more,
    };
    for (let i = 0; i <= lead; i++) {
      const frame = { alpha: 1, dt: i === 0 ? 0 : dt, time: i * dt };
      view.update(now, frame);
      if (i > lead - 3) game.render(frame);
    }
  },
});

const LEVELS = [0, 1, 2, 3, 3.5];
export default LEVELS.flatMap((level) => [
  still('1-far', -2400, level),
  still('2-toward', -700, level),
  still('3-beside', 0, level),
  still('4-past', 700, level, { next: 4 }),
]);
