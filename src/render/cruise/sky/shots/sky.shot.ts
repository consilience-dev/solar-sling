import type { ShotDef } from '../../../shots/types';
import { backdrop, drawPanels, LEGS, makeSky } from './scene';

const SPEEDS = [0, 0.6, 0.95];
const EXPECT = { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.6, maxClipped: 0.08 };

/** One place at rest and at two speeds. */
const strip = (id: string, leg: keyof typeof LEGS): ShotDef => ({
  id: `sky-${id}`,
  width: 1920,
  height: 540,
  expect: EXPECT,
  setup(shot) {
    const sky = makeSky(shot, LEGS[leg]);
    drawPanels(
      shot,
      SPEEDS.map((beta) => ({ sky, leg: LEGS[leg], beta })),
    );
  },
});

/** One place at rest, full frame. */
const still = (id: string, leg: keyof typeof LEGS): ShotDef => ({
  id: `sky-still-${id}`,
  expect: EXPECT,
  setup(shot) {
    drawPanels(shot, [{ sky: makeSky(shot, LEGS[leg]), leg: LEGS[leg], beta: 0 }]);
  },
});

/** The way in, at rest: the centre must fill more of the sky at each step. */
const approach: ShotDef = {
  id: 'sky-core-approach',
  width: 1920,
  height: 480,
  expect: EXPECT,
  setup(shot) {
    const panels = [12_000, 4000, 600, 20].map((radius) => {
      const leg = backdrop('bulge', 'bulge', [radius, radius], ['amber', 'amber'], 0.7, 52);
      return { sky: makeSky(shot, leg), leg, beta: 0 };
    });
    drawPanels(shot, panels);
  },
};

const forward = (id: string, panels: ReadonlyArray<{ beta: number; yaw?: number }>): ShotDef => ({
  id,
  width: panels.length > 1 ? 1920 : 1280,
  height: panels.length > 1 ? 540 : 720,
  expect: EXPECT,
  setup(shot) {
    const sky = makeSky(shot, LEGS.localArm);
    drawPanels(
      shot,
      panels.map((p) => ({ sky, leg: LEGS.localArm, ...p })),
    );
  },
});

const starsOnly: ShotDef = {
  id: 'sky-stars-only',
  width: 1920,
  height: 540,
  expect: { ...EXPECT, minLuma: 0.005, minCoverage: 0.02 },
  setup(shot) {
    const sky = makeSky(shot, LEGS.scutum);
    sky.object.getObjectByName('milky-way')!.visible = false;
    drawPanels(
      shot,
      SPEEDS.map((beta) => ({ sky, leg: LEGS.scutum, beta })),
    );
  },
};

/** At rest and fast, each in full and at half size. The two of a pair have to look the same. */
const half: ShotDef = {
  id: 'sky-half',
  width: 2560,
  height: 720,
  expect: EXPECT,
  setup(shot) {
    const [leg, sky] = [LEGS.scutum, makeSky(shot, LEGS.scutum)];
    const panels = [0, 0.9].flatMap((beta) =>
      [false, true].map((isHalf) => ({ sky, leg, beta, isHalf })),
    );
    drawPanels(shot, panels);
  },
};

export default [
  half,
  approach,
  starsOnly,
  forward('sky-rear-view', [{ beta: 0.9, yaw: 180 }]),
  forward('sky-still-b090', [{ beta: 0.9 }]),
  forward('sky-still-b0995', [{ beta: 0.995 }]),
  strip('local-arm', 'localArm'),
  strip('scutum', 'scutum'),
  strip('bulge', 'bulge'),
  strip('nuclear', 'nuclear'),
  still('local-arm', 'localArm'),
  still('scutum', 'scutum'),
  still('bulge', 'bulge'),
  still('nuclear', 'nuclear'),
] satisfies ShotDef[];
