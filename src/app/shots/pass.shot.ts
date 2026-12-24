import { defaultQuality } from '@/render/core/quality';
import { openPass } from '@/render/light/hole';
import type { ShotDef } from '@/render/shots/types';
import { light } from '@/sim';

const TUNING = {
  horizon: 1000,
  /** Frames before the picture, so that the camera and the eye have settled. */
  lead: 40,
  dt: 1 / 60,
};
const off = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };

/** A place on the way past: at `r` horizon radii from the hole, on the way in or out. */
interface Place {
  r: number;
  isOut?: boolean;
}

/** From a ship with hands off that the hole turns by `turn` degrees. No words and no marks. */
const still = (id: string, level: number, turn: number, place: Place, hasGas = true): ShotDef => ({
  id: `pass-${id}-level-${level}${hasGas ? '' : '-bare'}`,
  expect: { minLuma: 0.002, maxLuma: 0.8, minCoverage: 0.02, maxClipped: 0.2 },
  async setup(shot) {
    const { game, view } = await openPass(shot.canvas, defaultQuality('high'), shot.renderer);
    game.resize(shot.width, shot.height, 1);
    const { horizon, lead, dt } = TUNING;
    view.load(horizon);
    view.setGas(hasGas);
    const p = light.createHolePass(horizon, level, turn);
    const { ship } = p;
    const isThere = () => {
      const r = Math.hypot(ship.x, ship.y, ship.z) / horizon;
      const isLeaving = ship.x * ship.ux + ship.z * ship.uz > 0;
      return place.isOut ? isLeaving && r >= place.r : isLeaving || r <= place.r;
    };
    while (!p.end && !isThere()) light.stepHolePass(p, off);
    const speed = light.localSpeed(ship, horizon, { ux: 0, uy: 0, uz: 0 });
    const { x, y, z, outside } = ship;
    const size = Math.hypot(speed.ux, speed.uy, speed.uz);
    const nose = [speed.ux / size, speed.uy / size, speed.uz / size] as const;
    for (let i = 0; i <= lead; i++) {
      const frame = { alpha: 1, dt: i === 0 ? 0 : dt, time: i * dt };
      view.update(
        { x, y, z, ...speed, nose, up: [0, 1, 0], thrust: 0, reverse: 0, outside },
        frame,
      );
      if (i > lead - 3) game.render(frame);
    }
  },
});

export default [
  ...[1, 2, 3].flatMap((level) => [
    still('1-far', level, 90, { r: 11 }),
    still('2-near', level, 90, { r: 5 }),
    still('3-beside', level, 90, { r: 0 }),
    still('4-past', level, 90, { r: 5, isOut: true }),
  ]),
  still('2-near', 2, 90, { r: 5 }, false),
  still('3-beside', 2, 90, { r: 0 }, false),
  still('5-round', 2, 360, { r: 0 }),
];
