import { DEFAULT_BALANCE } from '@/contracts';
import type { ShotDef } from '@/render/shots/types';
import { beside, cine, stageOnly } from '@/render/transitions/shots/transitions.shot';
import { generatedContent } from '../generated';

const SEED = 7;

/** The real last stage of a run: the diner with the black hole behind it. */
const finale: ShotDef = {
  id: 'cine-diner',
  expect: { minLuma: 0.015, maxLuma: 0.6, minCoverage: 0.5, maxClipped: 0.08 },
  setup: (shot) => {
    const content = generatedContent(DEFAULT_BALANCE);
    const map = content.map({
      seed: SEED,
      difficulty: 'main',
      length: 'full',
      reason: 'hungry',
      daily: null,
    });
    const spec = content.system(map, map.nodes.length - 1);
    return cine(shot, 'dock', 9, stageOnly(spec, beside(spec, spec.dock!.body, 30, -1.2)));
  },
};
export default finale;
