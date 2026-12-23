import { defaultQuality } from '../../core/quality';
import type { ShotDef } from '../../shots/types';
import { DEMO_SETTINGS, type DemoSettings, openDemo } from '../demo-view';

const world = (id: string, t: number, settings: Partial<DemoSettings> = {}): ShotDef => ({
  id: `world-${id}`,
  expect: { minLuma: 0.01, maxLuma: 0.6, minCoverage: 0.3, maxClipped: 0.08 },
  async setup(shot) {
    const { game, view } = await openDemo(shot.canvas, defaultQuality('high'), shot.renderer);
    game.resize(shot.width, shot.height, 1);
    view.set({ ...DEMO_SETTINGS, ...settings });
    const frame = { alpha: 1, dt: 0, time: 20 + t };
    view.show(t, frame);
    game.render(frame);
  },
});

export default [
  world('1-far', -20),
  world('2-nearer', -10),
  world('3-near', -5.5),
  world('4-close', -2.4),
  world('5-lowest', 0),
  world('6-leaving', 2.4),
  world('7-behind', 5),
  world('8-gone', 14),
  world('giant-near', -3.6, { look: 'giant' }),
  world('giant-lowest', 0.3, { look: 'giant' }),
  world('moon', 3.9, { view: 'ahead' }),
];
