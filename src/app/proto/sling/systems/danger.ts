/** The second system and all after it: hull at stake, a bigger star, and rocks across the lines between rings. */
import { makeRng, PI } from '@/core';
import { GATE_BEARING, twoChains } from './chains';
import { addRocks, finishStage, layStage, type Place, type Plan } from './layout';
import { paramsFor } from './params';
import type { SlingSystem } from './types';

const TUNING = {
  radius: [415, 430] as const,
  star: {
    radius: [38, 46] as const,
    heat: [88, 98] as const,
    tempK: [3400, 9500] as const,
  },
  outer: [322, 334] as const,
  inner: [202, 210] as const,
  nudge: (3 * PI) / 180,
  tier: 0.5,
  belt: { r: 272, clumps: 5, perClump: 3, radius: 5, spread: 6, speed: 7 },
  classes: ['rocky', 'lava', 'desert', 'ocean', 'ice', 'gasGiant', 'iceGiant'] as const,
  bodyRadius: { giant: 9, other: 6 },
};

export function dangerSling(seed: number, nextStop: string, name = 'Danger'): SlingSystem {
  const rng = makeRng(seed);
  const t = TUNING;
  const context = { seed, params: paramsFor(seed, name, t.tier) };
  const looks: Array<Place['look']> = rng.shuffle([...t.classes]).map((kind) => ({
    class: kind,
    radius: t.bodyRadius[kind.endsWith('Giant') ? 'giant' : 'other'],
  }));
  const radius = rng.range(...t.radius);
  const plan: Plan = {
    kind: 'danger',
    radius,
    star: {
      radius: rng.range(...t.star.radius),
      heat: rng.range(...t.star.heat),
      tempK: rng.range(...t.star.tempK),
    },
    places: twoChains({
      radius,
      outer: rng.range(...t.outer),
      inner: rng.range(...t.inner),
      looks,
      nudge: () => rng.range(-t.nudge, t.nudge),
    }),
    gate: { bearing: GATE_BEARING, name: nextStop },
    hurtsHull: true,
    dir: rng.chance(0.5) ? 1 : -1,
  };
  const stage = layStage(rng, plan, context);
  addRocks(stage, rng, t.belt);
  return finishStage(stage, plan, context);
}
