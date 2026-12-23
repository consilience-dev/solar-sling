import type { BalanceConfig, TransitInput, TransitState } from '@/contracts';
import { DEFAULT_BALANCE, DT } from '@/contracts';
import { homeSystem } from '@/gen/systems';
import { SAMPLE_CONTEXT, sampleNode } from '@/gen/systems/testing';
import { run as runLogic, transit } from '@/sim';
import type { Prompt } from '@/ui/tutorial/model';
import { Coach } from './coach';
import { createSeenStore, type SeenBackend } from './seen';
import { createTutorialStore } from './store';

export const sim = transit.transitSim;

/** The numbers of feel pass 1 (plan item FB2). Use DEFAULT_BALANCE again once contracts carry them. */
const BALANCE: BalanceConfig = {
  ...DEFAULT_BALANCE,
  transit: { ...DEFAULT_BALANCE.transit, reelAuto: 0.6, reelK: 0.9, windK: 0.6 },
  ship: { ...DEFAULT_BALANCE.ship, maxTetherAngle: 7 * Math.PI },
};

/** Real seconds one tick takes when the game clock runs as fast as the app usually lets it. */
export const TICK_SECONDS = DT / 1.5;

export function setUp(backend?: SeenBackend) {
  const view = createTutorialStore();
  const seen = createSeenStore(backend);
  const coach = new Coach(sim, view, seen);
  return { view, seen, coach };
}

/** Home as a new player enters it. */
export function homeState(): TransitState {
  const spec = homeSystem({ ...sampleNode('sunlike', 1, 0), id: 0 }, SAMPLE_CONTEXT);
  const run = runLogic.createRun(
    { seed: 1, difficulty: 'main', length: 'snack', reason: 'hungry', daily: null },
    BALANCE,
  );
  const lane = spec.entryLanes.findIndex((l) => l.label === 'centre');
  return sim.create(spec, { lane, w: run.w }, run.stats, { ...run.res }, BALANCE);
}

/** Decides the keys for one tick from what is on screen. */
export type Player = (input: TransitInput, prompt: Prompt | null, s: TransitState) => void;

export interface Trip {
  state: TransitState;
  /** Seconds the player spent, slow motion and retries included. */
  seconds: number;
  rewinds: number;
  prompts: Prompt[];
}

/** Flies the first system with the coach on board. `each` runs after every tick. */
export function flyHome(
  { coach, view }: ReturnType<typeof setUp>,
  player: Player,
  each: (s: TransitState) => void = () => {},
  limitSeconds = 600,
): Trip {
  const state = homeState();
  const input: TransitInput = { anchor: false, steer: 0, boost: false, reel: 0 };
  const trip: Trip = { state, seconds: 0, rewinds: 0, prompts: [] };
  coach.startRun(true);
  coach.enterMode('transit');
  coach.enterTransit(state);
  while (state.outcome === null && trip.seconds < limitSeconds) {
    const seconds = TICK_SECONDS / coach.pace();
    trip.seconds += seconds;
    Object.assign(input, { anchor: false, steer: 0, boost: false, reel: 0 });
    player(input, view.prompt.peek(), state);
    coach.readTransit(state, input);
    sim.step(state, input);
    if (coach.afterTransit(state)) trip.rewinds++;
    coach.frame(seconds);
    const prompt = view.prompt.peek();
    if (prompt && prompt !== trip.prompts.at(-1)) trip.prompts.push(prompt);
    each(state);
  }
  return trip;
}
