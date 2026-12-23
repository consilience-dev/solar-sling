/** The second system and all after it: hull at stake, rocks on the fast way, and every time another board. */
import type { HazardSpec } from '@/contracts';
import { derive, makeRng } from '@/core';
import type { ProtoSystem } from '../types';
import { makeBoard, type RockTrait, type StarTrait } from './board';
import { isFair } from './fair';
import { guard } from './guards';
import { type BoardKnobs, boardKnobs, dealt } from './knobs';
import { addRocks, finishStage, layStage, type Place, type Plan } from './layout';
import { paramsFor } from './params';

const TUNING = {
  tempK: [3400, 9500] as const,
  tier: 0.5,
  rock: 4.5,
  classes: ['rocky', 'lava', 'desert', 'ocean', 'ice', 'gasGiant', 'iceGiant'] as const,
  bodyRadius: { giant: 9, other: 6 },
  /** Boards drawn before giving up. Every second or third one is good. */
  tries: 400,
};

const STARS: readonly StarTrait[] = ['off', 'big', 'plain'];
const ROCKS: readonly RockTrait[] = ['belt', 'clump', 'belt', 'belt', 'clump'];
/** Which side the safe way is on, before the plan is mirrored: 1 is right. */
const SAFE_SIDES = [1, 1, -1, -1] as const;
/** Number of a system in which everything has arrived. */
const LATE = 3;
/** After this many turns the traits come round again in the same company. */
export const TURNS = 60;

function draw(
  seed: number,
  nextStop: string,
  name: string,
  turn: number,
  knobs: BoardKnobs,
): ProtoSystem | null {
  const rng = makeRng(seed);
  const t = TUNING;
  const dir = SAFE_SIDES[turn % SAFE_SIDES.length]!;
  // The gate changes sides from one system to the next, whichever side is the safe one.
  const side = turn % 2 === 0 ? 1 : -1;
  const board = makeBoard(rng, {
    star: STARS[turn % STARS.length]!,
    rocks: ROCKS[turn % ROCKS.length]!,
    toSafeSide: side === dir,
  });
  if (!board) return null;
  const looks: Array<Place['look']> = rng.shuffle([...t.classes]).map((kind) => ({
    class: kind,
    radius: t.bodyRadius[kind.endsWith('Giant') ? 'giant' : 'other'],
  }));
  const plan: Plan = {
    radius: board.radius,
    star: { ...board.star, tempK: rng.range(...t.tempK) },
    places: dealt(board.places, knobs).map((place, i) => ({
      ...place,
      look: looks[i % looks.length]!,
    })),
    gate: { bearing: board.gate, name: nextStop, half: knobs.gateHalf },
    safe: false,
    dir,
  };
  const stage = layStage(rng, plan, paramsFor(seed, name, t.tier));
  const { places: rocks, ...way } = board.rocks;
  const some = rocks.slice(0, knobs.rocks);
  if (some.length > 0) addRocks(stage, rng, { ...way, places: some, radius: t.rock });
  return finishStage(stage, plan);
}

const rocksOf = (h: HazardSpec) => (h.kind === 'belt' ? h.rocks : []);

/** `turn` picks the traits. Systems with neighbouring turns have the gate on other sides and other stars. */
export function dangerSling(
  seed: number,
  nextStop: string,
  name = 'Danger',
  turn = seed,
  knobs = boardKnobs(LATE),
): ProtoSystem {
  for (let i = 0; i < TUNING.tries; i++) {
    const system = draw(derive(seed, 'board', i), nextStop, name, turn, knobs);
    if (!system || !isFair(system)) continue;
    const left = knobs.rocks - system.spec.hazards.flatMap(rocksOf).length;
    const more = guard(system, makeRng(derive(seed, 'guard')), left);
    if (more) system.spec.hazards.push(more);
    return system;
  }
  throw new Error(`no fair board for seed ${seed}`);
}
