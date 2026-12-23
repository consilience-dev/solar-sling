/** The second system and all after it: hull at stake, a bigger star, and rocks across the lines between rings. */
import { makeRng, PI } from '@/core';
import type { ProtoSystem } from '../types';
import { GATE_BEARING, twoChains } from './chains';
import { addRocks, finishStage, layStage, type Place, type Plan } from './layout';
import { paramsFor } from './params';

const TUNING = {
  radius: [372, 385] as const,
  star: {
    radius: [34, 41] as const,
    heat: [78, 87] as const,
    tempK: [3400, 9500] as const,
  },
  outer: [289, 299] as const,
  inner: [186, 192] as const,
  first: 0.22,
  nudge: (3 * PI) / 180,
  tier: 0.5,
  belt: { r: 244, perClump: 3, radius: 5, spread: 6, speed: 7 },
  /** Degrees round the star. None starts near the first body: the way out of the first sling is always open. */
  clumps: [-30, 75, 120, 170],
  clumpNudge: 12,
  classes: ['rocky', 'lava', 'desert', 'ocean', 'ice', 'gasGiant', 'iceGiant'] as const,
  bodyRadius: { giant: 9, other: 6 },
};

export function dangerSling(seed: number, nextStop: string, name = 'Danger'): ProtoSystem {
  const rng = makeRng(seed);
  const t = TUNING;
  const looks: Array<Place['look']> = rng.shuffle([...t.classes]).map((kind) => ({
    class: kind,
    radius: t.bodyRadius[kind.endsWith('Giant') ? 'giant' : 'other'],
  }));
  const radius = rng.range(...t.radius);
  const plan: Plan = {
    radius,
    star: {
      radius: rng.range(...t.star.radius),
      heat: rng.range(...t.star.heat),
      tempK: rng.range(...t.star.tempK),
    },
    places: twoChains({
      radius,
      first: t.first,
      outer: rng.range(...t.outer),
      inner: rng.range(...t.inner),
      looks,
      nudge: () => rng.range(-t.nudge, t.nudge),
    }),
    gate: { bearing: GATE_BEARING, name: nextStop },
    safe: false,
    dir: rng.chance(0.5) ? 1 : -1,
  };
  const stage = layStage(rng, plan, paramsFor(seed, name, t.tier));
  const clumps = t.clumps.map((a) => ((a + rng.range(-t.clumpNudge, t.clumpNudge)) * PI) / 180);
  addRocks(stage, rng, { ...t.belt, clumps });
  return finishStage(stage, plan);
}
