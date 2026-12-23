import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import { bests, tally } from '@/ui/screens/ending/state';
import { latest, Progress } from './meta';
import { KeyStore } from './persist';
import { FakeStorage } from './persist/test-kit';
import { CONFIG, headlessGame, tickUntil } from './test-kit';
import { createSeenStore } from './tutorial/seen';

/** A game in a browser tab. Opening a second one on the same storage is a reload. */
function tab(web: FakeStorage) {
  const progress = new Progress({ balance: DEFAULT_BALANCE, storage: new KeyStore(() => web) });
  return { progress, game: headlessGame({ progress }) };
}

/** Plays on autopilot until `mode` comes up. */
function playTo(web: FakeStorage, mode: string) {
  const { game } = tab(web);
  game.startRun(CONFIG);
  game.autoplay = true;
  expect(tickUntil(game, () => game.mode === mode)).toBe(true);
  return game;
}

describe('going on after a reload', () => {
  it('offers the same cards', () => {
    const web = new FakeStorage();
    const before = playTo(web, 'upgrade');
    const { game } = tab(web);
    game.resumeRun();
    expect(game.mode).toBe('upgrade');
    expect(game.session.run).toEqual(before.session.run);
    expect(game.session.run.offer!.cards.length).toBeGreaterThan(0);
  });

  it('shows the same map', () => {
    const web = new FakeStorage();
    const before = playTo(web, 'map');
    const { game } = tab(web);
    game.resumeRun();
    expect(game.mode).toBe('map');
    expect(game.session.run).toEqual(before.session.run);
    expect(game.session.map).toEqual(before.session.map);
  });

  it('starts the flight again for the price of a tow', () => {
    const web = new FakeStorage();
    const before = playTo(web, 'cruise');
    const { hull } = before.session.run.res;
    for (let i = 0; i < 100; i++) before.tick();
    const { game } = tab(web);
    game.resumeRun();
    expect(game.mode).toBe('cruise');
    expect(game.cruiseState!.t).toBe(0);
    expect(game.cruiseState!.targetNode).toBe(before.cruiseState!.targetNode);
    expect(game.session.run.res.hull).toBe(hull - 1);
  });

  it('costs nothing before the ship has left', () => {
    const web = new FakeStorage();
    const before = playTo(web, 'map');
    before.session.run.perks.push('scanner');
    expect(tickUntil(before, () => before.isChoosingLane)).toBe(true);
    const { game } = tab(web);
    // Somebody still in the first lesson is not asked for a lane.
    game.deps.coach.skip();
    game.resumeRun();
    expect(game.isChoosingLane).toBe(true);
    expect(game.session.run).toEqual(before.session.run);
  });

  it('reaches the diner across reloads at every menu, and books one win', () => {
    const web = new FakeStorage();
    tab(web).game.startRun(CONFIG);
    let resumed = 0;
    for (;;) {
      const { game, progress } = tab(web);
      if (!progress.savedRun.peek()) break;
      game.resumeRun();
      const mode = game.mode;
      game.autoplay = true;
      const isDone = () => game.mode !== mode && ['map', 'upgrade', 'ending'].includes(game.mode);
      expect(tickUntil(game, isDone)).toBe(true);
      resumed++;
    }
    expect(resumed).toBeGreaterThan(5);
    const { stats, daily, codex } = tab(web).progress.profile.peek();
    expect(stats).toMatchObject({ runs: 1, wins: 1 });
    expect(daily).toEqual({});
    expect(codex).toContain('the-diner');
  }, 30_000);

  it('has nothing to go on with after giving up', () => {
    const web = new FakeStorage();
    const before = playTo(web, 'map');
    before.abandonRun();
    const { game } = tab(web);
    game.resumeRun();
    expect(game.mode).toBe('title');
  });
});

describe('records', () => {
  it('shows the ending what there was to beat before this run', () => {
    const web = new FakeStorage();
    const first = playTo(web, 'ending').session.run.score;
    expect(first).toBeGreaterThan(0);
    expect(bests.value.score).toBeNull();
    playTo(web, 'ending');
    expect(bests.value.score).toBeGreaterThanOrEqual(first);
    expect(tally.value).not.toBeNull();
  });

  it('leaves the bill undivided when part of the run was not counted', () => {
    const web = new FakeStorage();
    playTo(web, 'map');
    const { game } = tab(web);
    game.resumeRun();
    game.abandonRun();
    expect(tally.value).toBeNull();
  });

  it('keeps the longest flow', () => {
    const { game, progress } = tab(new FakeStorage());
    game.startRun(CONFIG);
    game.autoplay = true;
    let longest = 0;
    tickUntil(game, () => {
      longest = Math.max(longest, game.cruiseState?.bestFlow ?? 0);
      return game.mode === 'ending';
    });
    expect(longest).toBeGreaterThan(0);
    expect(progress.profile.peek().stats.longestFlow).toBeCloseTo(longest, 9);
  });

  it('lets Flight School touch neither the saved run nor the totals', () => {
    const web = new FakeStorage();
    playTo(web, 'map');
    const { game, progress } = tab(web);
    const saved = progress.savedRun.peek();
    game.startRun({ ...CONFIG, seed: 9 }, { taught: true, school: 'flight' });
    expect(game.mode).toBe('cruise');
    game.abandonRun();
    expect(progress.savedRun.peek()).toEqual(saved);
    expect(progress.profile.peek().stats.runs).toBe(0);
  });
});

describe('without storage', () => {
  /** What a sandboxed frame does: even touching the storage throws. */
  const blocked = () => {
    throw new DOMException('denied', 'SecurityError');
  };

  it('plays on from memory', () => {
    const progress = new Progress({ balance: DEFAULT_BALANCE, storage: new KeyStore(blocked) });
    const game = headlessGame({ progress });
    progress.updateSettings({ volumes: { master: 0.1, music: 0, sfx: 0 } });
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    expect(progress.isPersistent.peek()).toBe(false);
    expect(progress.settings.peek().volumes.master).toBe(0.1);
    expect(progress.profile.peek().stats.runs).toBe(1);
  });

  it('teaches again after a reload, but not twice in one visit', () => {
    const storage = new KeyStore(blocked);
    createSeenStore(storage.at('seen')).update({ lessons: new Set(['swing']) });
    expect(createSeenStore(storage.at('seen')).get().lessons.has('swing')).toBe(true);
    expect(createSeenStore(new KeyStore(blocked).at('seen')).get().lessons.size).toBe(0);
  });
});

it('remembers the lessons after a reload', () => {
  const web = new FakeStorage();
  const seen = () => createSeenStore(new KeyStore(() => web).at('seen'));
  seen().update({ lessons: new Set(['swing']) });
  expect([...seen().get().lessons]).toEqual(['swing']);
});

it('announces only the last of the pages unlocked together', async () => {
  const shown: string[] = [];
  const announce = latest((key: string) => shown.push(key));
  announce('a');
  announce('b');
  await Promise.resolve();
  announce('c');
  await Promise.resolve();
  expect(shown).toEqual(['b', 'c']);
});
