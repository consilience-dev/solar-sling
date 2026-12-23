import type { CruiseSimApi } from '@/contracts/cruise';
import { clone, copyInto, create, hash, result } from './state';
import { step } from './step';

export { type AutopilotOptions, createAutopilot } from './autopilot';
export * from './fixtures';
export { HazardFlag, RingState } from './state';
export { type LegProblem, type LegProblemCode, validateLeg } from './validate';
export { clone, copyInto, create, hash, result, step };

export const cruiseSim: CruiseSimApi = { create, step, clone, copyInto, result, hash };
