import { describe, expect, it, vi } from 'vitest';
import type { BalanceConfig, CruiseOutcome, GameEvent, TransitOutcome } from '@/contracts';
import { DEFAULT_BALANCE, ShipMode } from '@/contracts';
import { run as runLogic, transit } from '@/sim';
import { pushToast } from '@/ui';
import { seat } from '@/ui/screens/ending/state';
import { fixtureContent } from './content';
import { runActions } from './game';
import { cruiseHud, paceRapidity, ringProgress, transitHud } from './hud';
import { holdPace, Pace, paceOf } from './pace';
import { BALANCE, CONFIG, headlessGame, tickUntil } from './test-kit';
import { Coach } from './tutorial/coach';
import { createSeenStore } from './tutorial/seen';
import { createTutorialStore } from './tutorial/store';

/** Hunger is off in every difficulty, but its rules still have to work when a balance turns it on. */
const HUNGRY: BalanceConfig = {
  ...BALANCE,
  difficulty: {
    ...BALANCE.difficulty,
    main: { ...BALANCE.difficulty.main, hungerMul: 1, starve: 'death' },
  },
};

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
const toCruise = (balance = BALANCE) => {
  const game = toMap(flying(headlessGame({ balance })));
  game.chooseDestination(1);
  return game;
};

describe('a stop', () => {
  it('holds the ship from the very tick it begins in', () => {
    const coach = new Coach(transit.transitSim, createTutorialStore(), createSeenStore());
    const game = flying(headlessGame({ coach }));
    coach.startRun(true);
    const s = game.transitState!;
    const isFlying = vi.spyOn(coach, 'afterTransit').mockImplementation(() => {
      if (s.tick === 5) coach.stop({ text: '', speaker: 'pilot', subject: null, until: 'next' });
      return false;
    });
    expect(tickUntil(game, () => !game.tick(), 100)).toBe(true);
    expect(s.tick).toBe(5);
    game.advance(0.2);
    expect(s.tick).toBe(5);
    isFlying.mockRestore();
  });
});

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
      const game = flying(headlessGame({ balance: HUNGRY }));
      endTransit(game, o);
      expect([game.mode, game.session.run.status]).toEqual(['ending', o]);
    },
  );

  it.each(['destroyed', 'starved'] as const)('ends the run when %s in Cruise', (o) => {
    const game = toCruise(HUNGRY);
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

  it('ends the run when a tow eats the last snacks, where hunger is on', () => {
    const game = toMap(flying(headlessGame({ balance: HUNGRY })));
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

describe('the last picture of a stage', () => {
  it('stays for the same real time however fast the ship was lost', () => {
    const seconds = (w: number) => {
      const game = flying();
      Object.assign(game.transitState!, { outcome: 'destroyed', w });
      game.transitState!.res.hull = 0;
      let passed = 0;
      while (game.mode === 'transit' && passed < 10) {
        game.advance(1 / 60);
        passed += 1 / 60;
      }
      return passed;
    };
    expect(seconds(2.5)).toBeCloseTo(seconds(0.3), 1);
    expect(seconds(2.5)).toBeGreaterThan(1.5);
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

  it('reads the flight: no food cost, distance and the rings of the target', () => {
    const game = toMap(flying(headlessGame({ content: fixtureContent(BALANCE) })));
    game.chooseDestination(2);
    const s = game.cruiseState!;
    s.ringState.fill(1, 0, 5);
    s.ringState[5] = 1;
    s.ringState[6] = 2;
    s.z = s.leg.length / 2;
    expect(ringProgress(s)).toEqual({ passed: 1, total: 5 });
    const hud = cruiseHud(game.session, s, BALANCE);
    expect(hud.ringsPassed).toBe(1);
    expect(hud.legCostPreview).toBeNull();
    const { nodes } = game.session.map;
    expect(hud.distanceLy).toBeCloseTo((nodes[0]!.radiusLy + nodes[2]!.radiusLy) / 2, 6);
  });
});

describe('flight moves', () => {
  it('dodges on Space, and shows the wait and the flow', () => {
    const game = toCruise();
    const s = game.cruiseState!;
    const hud = () => cruiseHud(game.session, s, BALANCE);
    expect(hud()).toMatchObject({ dodgeReady: 1, flow: false });
    game.deps.input.devices.key('KeyD', true);
    game.deps.input.devices.key('Space', true);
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

describe('pace', () => {
  /** Simulated seconds in half a real second of the slingshot at rapidity `w`. */
  const flown = async (w: number) => {
    const game = flying();
    await Promise.resolve();
    for (let i = 0; i < 30; i++) {
      game.transitState!.w = w;
      game.advance(1 / 60);
    }
    return game.transitState!.t;
  };

  it('runs faster than the clock from the start, and faster still for a fast ship', async () => {
    const slow = await flown(0.6);
    expect(slow).toBeGreaterThan(0.6);
    expect(await flown(2)).toBeGreaterThan(slow * 1.5);
    // A system would rush by at the clock of a flight, whose length follows the speed.
    expect(paceOf('transit', 9, BALANCE)).toBe(BALANCE.run.paceTransitMax);
    expect(paceOf('cruise', 9, BALANCE)).toBe(3.5);
  });

  it('slows a fast ship down while it is held, and shows the speed it would leave with', async () => {
    const game = flying();
    await Promise.resolve();
    const s = game.transitState!;
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        s.w = 3;
        game.advance(1 / 60);
      }
      return game.deps.loop.pace;
    };
    const free = frames(5);
    expect(free).toBeGreaterThan(2);
    Object.assign(s, { mode: ShipMode.Tethered, tWIn: 3 });
    s.w = 0.4;
    for (const mode of ['transit', 'finale'] as const)
      expect(transitHud(game.session, mode, s, null, BALANCE).w).toBe(0.4);
    expect(paceRapidity(s)).toBe(3); // the clock stays steady all the same
    const pace = new Pace();
    const hold = holdPace(1, BALANCE);
    expect(hold).toBe(BALANCE.run.paceHold);
    expect(pace.focused(free, hold, 0.15)).toBe(hold);
    expect(pace.focused(free, null, 0.15)).toBeGreaterThan(hold);
    expect(pace.focused(free, null, 0.15)).toBe(free);
    expect(pace.focused(1.3, hold, 1)).toBe(1.3);
    s.mode = ShipMode.Free;
    expect(paceRapidity(s)).toBe(0.4);
  });

  it('keeps the clock running while the ship brakes around the central black hole', async () => {
    const game = flying();
    await Promise.resolve();
    game.session.run.phase = 'finale';
    game.go('finale');
    game.chooseLane(1);
    await Promise.resolve();
    const s = game.transitState!;
    const paceAt = (tBody: number) => {
      for (let i = 0; i < 120; i++) {
        Object.assign(s, { mode: ShipMode.Tethered, tBody, tWIn: 3, tWRel: 1, tRadius: 60, w: 3 });
        game.advance(1 / 60);
      }
      return game.deps.loop.pace;
    };
    expect(paceAt(0)).toBeCloseTo(BALANCE.run.paceTransitMax!, 1);
    expect(paceAt(1)).toBeLessThanOrEqual(BALANCE.run.paceHold!);
  });

  it('slows further the faster the line whirls, down to a floor', () => {
    const { spinFocus = 0, paceHoldMin = 0 } = BALANCE.run;
    expect(holdPace(10, BALANCE)).toBeCloseTo(spinFocus / 10, 9);
    expect(holdPace(100, BALANCE)).toBe(paceHoldMin);
  });
});

describe('food', () => {
  it('never runs out, and still the clocks run', () => {
    const game = toMap();
    const { run } = game.session;
    run.res.snacks = 0.001;
    game.chooseDestination(1);
    game.autoplay = true;
    tickUntil(game, () => game.mode !== 'cruise');
    expect(run.status).toBe('active');
    expect(run.res.snacks).toBeGreaterThan(0);
    expect(run.shipYears).toBeGreaterThan(0);
  });

  it('repairs the hull at the end of a stage', () => {
    const game = flying();
    game.transitState!.res.hull = 1;
    game.transitState!.res.snacks = 1.5;
    endTransit(game, 'exited');
    expect(game.session.run.res).toMatchObject({ hull: 2, snacks: 0.5 });
  });
});

describe('upgrade offers', () => {
  it('deal new cards for scrap, and tell the screen', () => {
    const game = flying();
    endTransit(game, 'exited');
    const { run } = game.session;
    // Three cards, as after a good medal, so that there is something else to deal.
    const cards = Array.from({ length: 3 }, () => run.offer!.cards[0]!);
    run.offer!.cards = [...cards];
    run.offer!.reroll = { scrap: 10, exotic: 0 };
    run.res.scrap = 5;
    game.rerollUpgrades();
    expect(run.offer!.cards).toEqual(cards);
    run.res.scrap = 25;
    game.rerollUpgrades();
    expect(run.res.scrap).toBe(15);
    expect(run.offer!.cards).not.toEqual(cards);
    expect(game.deps.store.data.value.offer).toEqual(run.offer);
  });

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
