/** The first system: always the same. Star in the way, a safe way round the right, a faster one round the left. */
import { HOME_SYSTEM_NAME } from '@/content/names';
import { makeRng } from '@/core';
import type { ProtoSystem } from '../types';
import { GATE_BEARING, SAFE_ROUTE, twoChains } from './chains';
import { boardKnobs, dealt } from './knobs';
import { finishStage, layStage, type Plan } from './layout';
import { paramsFor } from './params';

const HOME_SEED = 1;
const HOME = {
  radius: 360,
  /** Takes the ship from 30% past half of light speed. */
  first: 0.28,
  star: { radius: 30, tempK: 5800, heat: 64 },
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

export function homeSling(nextStop: string, knobs = boardKnobs(0)): ProtoSystem {
  const plan: Plan = {
    radius: HOME.radius,
    star: HOME.star,
    places: dealt(
      twoChains({
        radius: HOME.radius,
        first: HOME.first,
        outer: 280,
        inner: 186,
        looks: HOME.looks,
      }),
      knobs,
    ),
    gate: { bearing: GATE_BEARING, name: nextStop, half: knobs.gateHalf },
    safe: true,
    route: SAFE_ROUTE,
    dir: 1,
  };
  return finishStage(
    layStage(makeRng(HOME_SEED), plan, paramsFor(HOME_SEED, HOME_SYSTEM_NAME)),
    plan,
  );
}
