/** The first system: always the same. Star in the way, safe chain round the right, faster chain past the star. */
import { makeRng } from '@/core';
import { GATE_BEARING, twoChains } from './chains';
import { finishStage, layStage, type Plan } from './layout';
import { paramsFor } from './params';
import type { SlingSystem } from './types';

const HOME_SEED = 1;
const HOME = {
  radius: 400,
  star: { radius: 34, tempK: 5800, heat: 72 },
  looks: [
    { class: 'terran', radius: 7 },
    { class: 'ocean', radius: 6 },
    { class: 'gasGiant', radius: 9 },
    { class: 'ice', radius: 6 },
    { class: 'desert', radius: 6 },
    { class: 'lava', radius: 6 },
    { class: 'rocky', radius: 6 },
  ],
} as const;

export function homeSling(nextStop: string): SlingSystem {
  const context = { seed: HOME_SEED, params: paramsFor(HOME_SEED, 'Home') };
  const plan: Plan = {
    kind: 'home',
    radius: HOME.radius,
    star: HOME.star,
    places: twoChains({ radius: HOME.radius, outer: 312, inner: 198, looks: HOME.looks }),
    gate: { bearing: GATE_BEARING, name: nextStop },
    hurtsHull: false,
    dir: 1,
  };
  return finishStage(layStage(makeRng(HOME_SEED), plan, context), plan, context);
}
