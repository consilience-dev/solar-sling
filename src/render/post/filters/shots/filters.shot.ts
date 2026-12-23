import type { ShotContext, ShotDef } from '../../../shots/types';
import { setPainterly } from '../painterly';
import { drawFrame, type Look } from './frame';
import { type FilterScene, nebula, planets, stage, star } from './scenes';

const EXPECT = { minLuma: 0.02, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.25 };

const SCENES: Record<string, (shot: ShotContext) => FilterScene> = { star, planets, stage, nebula };
const LOOKS: Record<string, Look> = {
  off: {},
  'painterly-05': { painterly: 0.5 },
  'painterly-10': { painterly: 1 },
  pixel: { pixel: true },
};

const matrix = Object.entries(SCENES).flatMap(([scene, make]) =>
  Object.entries(LOOKS).map(
    ([name, look]): ShotDef => ({
      id: `filter-${scene}-${name}`,
      expect: EXPECT,
      setup: (shot) => {
        drawFrame(shot, make(shot), look);
        setPainterly(1);
      },
    }),
  ),
);

export default matrix;
