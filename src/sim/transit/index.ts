import type { TransitSimApi } from '@/contracts';
import { bodyState, pickupPos } from './bodies';
import { releasePreview } from './motion';
import { predict } from './predict';
import { clone, copyInto, create, hash, result } from './state';
import { step } from './step';

export * from './fixtures';
export { validateSpec } from './validate';

export const transitSim: TransitSimApi = {
  create,
  step,
  clone,
  copyInto,
  bodyState,
  pickupPos,
  predict,
  releasePreview,
  result,
  hash,
};
export default transitSim;
