import type { RunConfig } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { makeRng } from '@/core';
import { defaultQuality } from '@/render/core/quality';
import { cruise, transit } from '@/sim';
import { createDemoPilot } from './autoplay';
import { NO_MOVES } from './camera-moves';
import { fixtureContent } from './content';
import { Crew } from './crew';
import { Game } from './game';
import { InputSource } from './input/source';
import { FixedLoop } from './loop';
import { createStore } from './store';
import { RunTally } from './tally';
import { Coach } from './tutorial/coach';
import { createSeenStore } from './tutorial/seen';
import { createTutorialStore } from './tutorial/store';
import type { GameDeps } from './types';

export const CONFIG: RunConfig = {
  seed: 1,
  difficulty: 'main',
  length: 'snack',
  reason: 'hungry',
  daily: null,
};

/** The balance the game really runs with. */
export const BALANCE = DEFAULT_BALANCE;

/** A game with the real simulations and nothing to draw on or play sound with. */
export function headlessGame(over: Partial<GameDeps> = {}): Game {
  const store = createStore(defaultQuality('high'));
  const nothing = () => {};
  const view = { load: () => Promise.resolve(), update: nothing, dispose: nothing };
  const game = new Game({
    balance: BALANCE,
    transit: transit.transitSim,
    cruise: cruise.cruiseSim,
    content: fixtureContent(BALANCE, 4),
    views: { transit: view, cruise: view },
    audio: {
      init: () => Promise.resolve(),
      setVolumes: nothing,
      setMode: nothing,
      handleEvents: nothing,
      setParams: nothing,
      suspend: nothing,
      resume: nothing,
    },
    moves: NO_MOVES,
    input: new InputSource(),
    loop: new FixedLoop(),
    store,
    tally: new RunTally(),
    crew: new Crew(store, makeRng(1)),
    coach: new Coach(transit.transitSim, createTutorialStore(), createSeenStore()),
    bots: {
      transit: () => createDemoPilot(transit.transitSim),
      cruise: () => cruise.createAutopilot(),
    },
    onError: (error) => {
      throw error;
    },
    ...over,
  });
  game.go('title');
  return game;
}

/** Ticks until `done` or the limit. Returns whether it finished. */
export function tickUntil(game: Game, done: () => boolean, limit = 120 * 60 * 15): boolean {
  for (let i = 0; i < limit; i++) {
    if (done()) return true;
    game.tick();
  }
  return done();
}
