import { DEFAULT_BALANCE } from '@/contracts';
import { derive } from '@/core';
import type { GenParams } from '@/gen/systems/types';

/** What the shared kit asks of a map node. The prototype has no map, so most of it is a plain middle value. */
export function paramsFor(seed: number, name: string, tier = 0): GenParams {
  return {
    node: {
      id: seed,
      layer: 1,
      region: 'sagittariusArm',
      radiusLy: 20000,
      lateral: 0,
      archetype: 'sunlike',
      tier,
      seed: derive(seed, 'sling'),
      name,
      preview: { boost: 3, risk: 2, loot: [] },
      boostFactor: 1,
      lifeline: false,
    },
    dwPar: 0.5,
    exitBearings: [],
    balance: DEFAULT_BALANCE,
    attempt: 0,
  };
}
