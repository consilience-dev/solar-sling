import { expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { run as runLogic } from '@/sim';
import { bests, missesSpicyPaint } from '@/ui/screens/ending/state';
import { runActions } from './game';
import { generatedContent } from './generated';
import { Progress } from './meta';
import { KeyStore } from './persist';
import { FakeStorage } from './persist/test-kit';
import { runRules } from './rules';
import { headlessGame, tickUntil } from './test-kit';

const SHORT = { seed: 7, difficulty: 'main', length: 'short', daily: false } as const;
const STOPS = 4;

/** A game with real maps in a browser tab. A second one on the same storage is a reload. */
function tab(web = new FakeStorage()) {
  const progress = new Progress({ balance: DEFAULT_BALANCE, storage: new KeyStore(() => web) });
  const game = headlessGame({ progress, content: generatedContent(DEFAULT_BALANCE) });
  const { startRun } = runActions(game, { today: () => '2026-12-23', randomSeed: () => 1 });
  return { web, progress, game, startRun };
}

it('plays a short run by one set of rules, from the map to the distance and the par speeds', () => {
  const { game, startRun } = tab();
  startRun(SHORT);
  const { run, map, balance } = game.session;
  expect(map.layers).toHaveLength(STOPS);
  expect(runLogic.layerCount('snack', balance)).toBe(STOPS);
  expect(run.distanceLy).toBeCloseTo(map.totalLy, 6);
  expect(map.parW).toEqual(map.layers.map((_, k) => runLogic.parW(k, STOPS, balance)));
  expect(balance).toEqual(runRules(DEFAULT_BALANCE, true));
});

it('leaves the other lengths and the daily run as they were', () => {
  const layersOf = (options: Parameters<ReturnType<typeof tab>['startRun']>[0]) => {
    const { game, startRun } = tab();
    startRun(options);
    return game.session.map.layers.length;
  };
  expect(layersOf({ ...SHORT, length: 'snack' })).toBe(8);
  expect(layersOf({ ...SHORT, length: 'full' })).toBe(12);
  expect(layersOf({ ...SHORT, daily: true })).toBe(12);
});

it('goes on with a short run after a reload, on the same map and by the same rules', () => {
  const { web, game, startRun } = tab();
  startRun(SHORT);
  const later = tab(web).game;
  later.resumeRun();
  expect(later.mode).not.toBe('title');
  expect(later.session.map).toEqual(game.session.map);
  expect(later.session.balance).toEqual(game.session.balance);
  const { config, distanceLy, stats } = game.session.run;
  expect(later.session.run).toMatchObject({ config, distanceLy, stats });
});

it('compares a short run with short runs only', () => {
  const { progress, game, startRun } = tab();
  startRun({ ...SHORT, length: 'snack' });
  game.session.run.score = 5000;
  game.abandonRun();
  game.backToTitle();
  startRun(SHORT);
  game.session.run.score = 300;
  game.abandonRun();
  expect(bests.value.score).toBeNull();
  expect(progress.profile.peek().best.main).toEqual({ short: 300, snack: 5000, full: 0 });
});

it('suggests the short run until the Diner is reached', () => {
  const web = new FakeStorage();
  const progress = new Progress({ balance: DEFAULT_BALANCE, storage: new KeyStore(() => web) });
  // Hand-made places, which the autopilot is sure to get through.
  const game = headlessGame({ progress });
  const { startRun } = runActions(game, { today: () => '', randomSeed: () => 1 });
  expect(progress.suggestedTrip.peek()).toBe('short');
  startRun(SHORT);
  game.abandonRun();
  expect(progress.suggestedTrip.peek()).toBe('short');
  game.backToTitle();
  game.autoplay = true;
  startRun(SHORT);
  expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
  expect(game.session.run.status).toBe('won');
  expect(progress.suggestedTrip.peek()).toBe('snack');
  expect(tab(web).progress.suggestedTrip.peek()).toBe('snack');
});

it('keeps the paint of Extra Spicy for a longer run, and says so once it was missed', () => {
  const end = (options: Parameters<ReturnType<typeof tab>['startRun']>[0]) => {
    const { game, progress, startRun } = tab();
    startRun(options);
    Object.assign(game.session.run, { status: 'won', phase: 'ended' });
    game.followRun();
    return { paints: progress.profile.peek().paints, isMissed: missesSpicyPaint.value };
  };
  const short = end({ ...SHORT, difficulty: 'spicy' });
  expect(short.paints).not.toContain('chili');
  expect(short.isMissed).toBe(true);
  const snack = end({ ...SHORT, difficulty: 'spicy', length: 'snack' });
  expect(snack.paints).toContain('chili');
  expect(snack.isMissed).toBe(false);
  expect(end(SHORT)).toMatchObject({ isMissed: false });
});
