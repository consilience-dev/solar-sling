import { describe, expect, it, vi } from 'vitest';
import type { CruiseOutcome, GameEvent, TransitOutcome } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { run as runLogic } from '@/sim';
import { BEFORE_PLAYTEST } from '@/sim/before-playtest';
import { pushToast } from '@/ui';
import { seat } from '@/ui/screens/ending/state';
import { fixtureContent } from './content';
import { runActions } from './game';
import { cruiseHud, ringProgress, transitHud } from './hud';
import { stageBalance } from './speed-limit';
import { CONFIG, headlessGame, tickUntil } from './test-kit';

const flying = (game = headlessGame()) => {
  game.startRun(CONFIG);
  game.chooseLane(1);
  return game;
};

/** Ends the stage being flown with the given outcome and waits for the mode to change. */
function endTransit(game: ReturnType<typeof flying>, outcome: TransitOutcome) {
  const mode = game.mode;
  game.transitState!.outcome = outcome;
  if (outcome === 'destroyed') game.transitState!.res.hull = 0;
  if (outcome === 'starved') game.transitState!.res.snacks = 0;
  expect(tickUntil(game, () => game.mode !== mode, 1000)).toBe(true);
}
function endCruise(game: ReturnType<typeof flying>, outcome: CruiseOutcome) {
  const s = game.cruiseState!;
  s.outcome = outcome;
  s.arrivedNode = s.targetNode;
  s.entryQuality = 0.2;
  if (outcome === 'destroyed') s.res.hull = 0;
  if (outcome === 'starved') s.res.snacks = 0;
  expect(tickUntil(game, () => game.mode !== 'cruise', 1000)).toBe(true);
}
const toMap = (game = flying()) => {
  endTransit(game, 'exited');
  game.chooseUpgrade(null);
  return game;
};
const toCruise = (start = flying()) => {
  const game = toMap(start);
  game.chooseDestination(1);
  return game;
};

/** The rules with hunger on, which no difficulty uses at the moment. */
const hungry = () => flying(headlessGame({ balance: BEFORE_PLAYTEST }));

/** Whole runs take seconds on a slow machine. */
const WHOLE_RUN = { timeout: 60_000 };

describe('a whole run', WHOLE_RUN, () => {
  it('goes from the title to the diner on autoplay', () => {
    const game = headlessGame();
    game.startRun(CONFIG);
    game.autoplay = true;
    expect(tickUntil(game, () => game.mode === 'ending')).toBe(true);
    const stage = ['transit', 'upgrade', 'map', 'cruise'];
    expect(game.visited).toEqual([...stage, ...stage, ...stage, 'finale', 'ending']);
    const { run } = game.session;
    expect(run.status).toBe('won');
    // Everyone who arrives gets a table, and it matches the stars of the run.
    expect(seat.peek()).toMatchObject({ stars: run.stars ?? 0 });
    game.backToTitle();
    game.startRun(CONFIG);
    game.abandonRun();
    expect(seat.peek()).toBeNull();
  });

  it('replays to the same result from its recording', () => {
    const first = headlessGame();
    first.startRun(CONFIG);
    first.autoplay = true;
    tickUntil(first, () => first.mode === 'upgrade');
    const second = flying();
    second.deps.input.play(first.deps.input.recording());
    tickUntil(second, () => second.mode === 'upgrade');
    expect(second.session.run.w).toBe(first.session.run.w);
    expect(second.session.run.exitBearing).toBe(first.session.run.exitBearing);
  });
});

describe('mode changes', () => {
  it('waits for a lane, then flies', () => {
    const game = headlessGame();
    game.startRun(CONFIG);
    expect([game.mode, game.isChoosingLane, game.isFlying]).toEqual(['transit', true, false]);
    // The interface draws the arrival chart from this.
    const { choosingLane } = game.deps.store;
    expect(choosingLane!.value).toBe(true);
    game.chooseLane(7);
    expect(game.isChoosingLane).toBe(true);
    game.chooseLane(0);
    expect(choosingLane!.value).toBe(false);
    expect([game.isChoosingLane, game.isFlying]).toEqual([false, true]);
    expect(game.transitState!.x).toBeLessThan(0);
  });

  it('takes the centre lane without asking after a poor approach', () => {
    const game = toCruise();
    endCruise(game, 'arrived');
    expect([game.mode, game.isChoosingLane]).toEqual(['transit', false]);
  });

  it.each(['destroyed', 'swallowed', 'starved'] as const)(
    'ends the run when %s in Transit',
    (o) => {
      const game = o === 'starved' ? hungry() : flying();
      endTransit(game, o);
      expect([game.mode, game.session.run.status]).toEqual(['ending', o]);
    },
  );

  it.each(['destroyed', 'starved'] as const)('ends the run when %s in Cruise', (o) => {
    const game = toCruise(o === 'starved' ? hungry() : flying());
    endCruise(game, o);
    expect([game.mode, game.session.run.status]).toEqual(['ending', o]);
  });

  it.each([true, false])(
    'says so when the ship was towed (%s), with the hull it has left',
    (strays) => {
      const game = toMap(flying(headlessGame()));
      const hull = game.session.run.res.hull;
      if (strays) game.session.run.exitBearing = 3;
      game.chooseDestination(1);
      expect(game.mode).toBe('cruise');
      const notes = game.deps.store.toasts.value.filter((t) => t.text.startsWith('Towed'));
      expect(notes.map((t) => t.detail)).toEqual(strays ? [`Hull ${hull - 1}`] : []);
    },
  );

  it('ends the run when the tow at the start of a leg eats the last snacks', () => {
    const game = toMap(hungry());
    game.session.run.exitBearing = 3;
    game.session.run.res.snacks = 0.1;
    game.chooseDestination(1);
    expect([game.mode, game.session.run.status]).toEqual(['ending', 'starved']);
    expect(game.deps.store.mode.value).toBe('ending');
  });

  it('starts the finale again after flying past the diner', () => {
    const game = flying();
    const { run, map } = game.session;
    run.layer = map.layers.length - 1;
    run.nodeId = map.layers.at(-1)![0]!;
    run.phase = 'finale';
    game.go('finale');
    game.chooseLane(1);
    game.transitState!.outcome = 'exited';
    const visits = game.visited.length;
    tickUntil(game, () => game.visited.length > visits, 1000);
    expect(game.mode).toBe('finale');
    expect(run.status).toBe('active');
  });

  it('ignores choices that do not fit the moment, such as double clicks', () => {
    const game = toMap();
    game.chooseUpgrade(0);
    game.chooseLane(1);
    game.chooseDestination(999);
    expect(game.mode).toBe('map');
    game.chooseDestination(1);
    game.chooseDestination(2);
    expect(game.mode).toBe('cruise');
    expect(game.cruiseState!.targetNode).toBe(1);
    game.startRun(CONFIG);
    expect(game.mode).toBe('cruise');
  });

  it('can be abandoned while paused, and started again', () => {
    const game = toCruise();
    game.pause(true);
    expect(game.isFlying).toBe(false);
    game.abandonRun();
    expect([game.mode, game.session.run.status]).toEqual(['ending', 'abandoned']);
    expect(game.deps.store.paused.value).toBe(false);
    game.startRun({ ...CONFIG, seed: 2 });
    expect([game.mode, game.session.run.config.seed]).toEqual(['transit', 2]);
  });

  it('gives the daily run the same seed all day', () => {
    const game = headlessGame();
    const actions = runActions(game, { today: () => '2026-12-23', randomSeed: () => 5 });
    actions.startRun({ seed: 9, difficulty: 'main', length: 'snack', daily: true });
    const daily = game.session.run.config;
    expect(daily.daily).toBe('2026-12-23');
    expect(daily.seed).not.toBe(9);
    game.abandonRun();
    actions.startRun({ seed: null, difficulty: 'spicy', length: 'snack', daily: false });
    expect(game.session.run.config).toMatchObject({ seed: 5, daily: null, difficulty: 'spicy' });
  });
});

describe('presentation', () => {
  it('hands every event to the sound, once', () => {
    const heard: GameEvent[] = [];
    const game = headlessGame();
    game.deps.audio.handleEvents = (events) => heard.push(...events);
    game.startRun(CONFIG);
    game.autoplay = true;
    tickUntil(game, () => game.mode === 'upgrade');
    expect(heard.filter((e) => e.type === 'exit')).toHaveLength(1);
    const { tethers } = game.session.run.history[0]!;
    expect(heard.filter((e) => e.type === 'tetherEngage')).toHaveLength(tethers);
  });

  it('draws only after the view has loaded', async () => {
    const update = vi.fn();
    const view = { load: () => Promise.resolve(), update, dispose: () => {} };
    const game = headlessGame({ views: { transit: view, cruise: view } });
    game.startRun(CONFIG);
    game.chooseLane(1);
    const frame = { alpha: 0, dt: 0, time: 0 };
    game.frame(frame);
    expect(update).not.toHaveBeenCalled();
    await Promise.resolve();
    game.frame(frame);
    expect(update).toHaveBeenCalledOnce();
  });

  /** A game in flight whose view loads when `load` settles. */
  const waitingFor = (load: Promise<void>, onError = vi.fn()) => {
    const view = { load: () => load, update: () => {}, dispose: () => {} };
    const game = headlessGame({ views: { transit: view, cruise: view }, onError });
    game.startRun(CONFIG);
    game.chooseLane(1);
    return game;
  };

  it('holds the ship still until the view is there', async () => {
    let loaded = () => {};
    const load = new Promise<void>((resolve) => {
      loaded = resolve;
    });
    const game = waitingFor(load);
    for (let i = 0; i < 10; i++) game.advance(0.1);
    expect(game.transitState!.t).toBe(0);
    loaded();
    await load;
    game.advance(0.05);
    expect(game.transitState!.t).toBeGreaterThan(0);
  });

  it('flies on when the view cannot load', async () => {
    const onError = vi.fn();
    const game = waitingFor(Promise.reject(new Error('no view')), onError);
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledOnce();
    game.advance(0.05);
    expect(game.transitState!.t).toBeGreaterThan(0);
  });
});

describe('HUD', () => {
  it('runs both clocks during a system, up to what the run then adds', () => {
    const game = flying(headlessGame());
    game.autoplay = true;
    const frame = { alpha: 0, dt: 0, time: 0 };
    const hud = () => game.deps.store.hud.value;
    tickUntil(game, () => game.transitState?.outcome != null);
    game.frame(frame);
    const { galaxyYears, shipYears } = hud();
    expect(galaxyYears).toBeGreaterThan(0);
    tickUntil(game, () => game.mode === 'upgrade');
    expect(galaxyYears).toBeCloseTo(game.session.run.galaxyYears, 6);
    expect(shipYears).toBeCloseTo(game.session.run.shipYears, 6);
  });

  it('reads the slingshot stage', () => {
    const game = flying();
    const s = game.transitState!;
    s.heat = 0.3;
    s.res.fuel = 12;
    s.tSweep = s.stats.maxTetherAngle / 4;
    const free = transitHud(game.session, 'transit', s, null, DEFAULT_BALANCE);
    expect(free).toMatchObject({ fuel: 12, heat: 0.3, tethered: false, dwPreview: null });
    expect(free.beta).toBeCloseTo(Math.tanh(s.w), 12);
    expect(free.gamma).toBeCloseTo(Math.cosh(s.w), 12);
    expect(free.parW).toBe(game.session.map.parW[1]);
    const preview = { w: 0.5, dw: 0.2, bearing: 0, wBest: 0.6, bearingBest: 0 };
    const held = transitHud(game.session, 'transit', s, preview, DEFAULT_BALANCE);
    expect(held).toMatchObject({ tethered: true, dwPreview: 0.2, tetherHeat: 0.25 });
  });

  it('reads the flight: leg cost, distance and the rings of the target', () => {
    const game = toMap(
      flying(headlessGame({ balance: BEFORE_PLAYTEST, content: fixtureContent(BEFORE_PLAYTEST) })),
    );
    game.chooseDestination(2);
    const s = game.cruiseState!;
    s.ringState.fill(1, 0, 5);
    s.ringState[5] = 1;
    s.ringState[6] = 2;
    s.z = s.leg.length / 2;
    expect(ringProgress(s)).toEqual({ passed: 1, total: 5 });
    const hud = cruiseHud(game.session, s);
    expect(hud.ringsPassed).toBe(1);
    expect(hud.legCostPreview).toBeCloseTo(
      s.leg.legLy / 2 / Math.sinh(s.w) / s.leg.tauStarYears,
      9,
    );
    const { nodes } = game.session.map;
    expect(hud.distanceLy).toBeCloseTo((nodes[0]!.radiusLy + nodes[2]!.radiusLy) / 2, 6);
  });
});

describe('flight moves', () => {
  it('dodges on Shift, and shows the wait and the flow', () => {
    const game = toCruise();
    const s = game.cruiseState!;
    const hud = () => cruiseHud(game.session, s);
    expect(hud()).toMatchObject({ dodgeReady: 1, flow: false });
    game.deps.input.devices.key('KeyD', true);
    game.deps.input.devices.key('ShiftLeft', true);
    game.tick();
    expect(s.dodgeTimer).toBeGreaterThan(0);
    expect(hud().dodgeReady).toBeLessThan(0.1);
    s.flowActive = true;
    expect(hud().flow).toBe(true);
  });
});

describe('messages', () => {
  it('about the flight are gone when a choice comes up', () => {
    const game = flying();
    pushToast(game.deps.store, { kind: 'sling', text: 'PERFECT', tone: 'good' });
    endTransit(game, 'exited');
    expect(game.mode).toBe('upgrade');
    expect(game.deps.store.toasts.value).toEqual([]);
  });
});

describe('the crew', () => {
  it('still comments on an upgrade once the map is open', () => {
    const game = flying();
    game.session.run.res.scrap = 999;
    endTransit(game, 'exited');
    game.deps.crew.advance(10); // nobody has spoken for a while
    const card = game.session.run.offer!.cards.findIndex((c) => c.affordable);
    game.chooseUpgrade(card);
    expect(game.mode).toBe('map');
    expect(game.deps.store.toasts.value).toHaveLength(1);
  });
});

describe('speed limit', () => {
  it('holds a system and the leg after it to a fixed lead over par, but not the finale', () => {
    const { maxW } = BEFORE_PLAYTEST.run;
    const game = hungry();
    const { map } = game.session;
    const limit = map.parW[1]! + BEFORE_PLAYTEST.par.leadCap;
    expect(limit).toBeLessThan(maxW);
    expect(game.transitState!.balance.run.maxW).toBeCloseTo(limit, 9);
    game.transitState!.w = maxW;
    toMap(game);
    game.chooseDestination(1);
    expect(game.cruiseState!.w).toBeCloseTo(limit, 9);
    expect(stageBalance(map.parW.length - 1, map, BEFORE_PLAYTEST)).toBe(BEFORE_PLAYTEST);
  });
});

describe('upgrade offers', () => {
  it('depend on the seed and the stage only, and an open offer stays', () => {
    const atUpgrade = () => {
      const game = flying();
      endTransit(game, 'exited');
      return game;
    };
    const game = atUpgrade();
    const { offer } = game.session.run;
    expect(atUpgrade().session.run.offer).toEqual(offer);
    game.go('upgrade');
    expect(game.session.run.offer).toBe(offer);
  });
});

describe('fixture content', () => {
  it('gives every stop its own sky, in the main colour the flight there ends in', () => {
    const content = fixtureContent(DEFAULT_BALANCE);
    const map = content.map(CONFIG);
    const skies = map.nodes.map((node) => content.system(map, node.id).backdrop);
    expect(new Set(skies.map((sky) => sky.seed)).size).toBe(map.nodes.length);
    for (const { from, to } of map.edges)
      expect(content.leg(map, from).backdrop.paletteTo).toBe(skies[to]!.palette);
  });

  it.each(['snack', 'full'] as const)('builds a connected %s map', (length) => {
    const content = fixtureContent(DEFAULT_BALANCE);
    const config = { ...CONFIG, length };
    const map = content.map(config);
    expect(map.layers).toHaveLength(runLogic.layerCount(length, DEFAULT_BALANCE));
    expect(content.map(config)).toEqual(map);
    for (const node of map.nodes) {
      const spec = content.system(map, node.id);
      expect(spec.nodeId).toBe(node.id);
      const routes = map.edges.filter((e) => e.from === node.id);
      expect(spec.exitBearings).toEqual(routes.map((e) => e.bearing));
      if (routes.length === 0) continue;
      const leg = content.leg(map, node.id);
      expect(leg.destinations.map((d) => d.nodeId)).toEqual(routes.map((e) => e.to));
    }
  });
});
