import { effect } from '@preact/signals';
import { createAudio } from '@/audio';
import { noisyPlayer, PROFILES } from '@/bots';
import type { FrameInfo } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { makeRng } from '@/core';
import { pickTier } from '@/render/core';
import { registerCruiseLayer } from '@/render/cruise/layers';
import { registerTransitLayer } from '@/render/transit/layers';
import { transitions } from '@/render/transitions';
import { cruise, transit } from '@/sim';
import { mountUi, pushToast } from '@/ui';
import { createControls } from '@/ui/bindings';
import { announceCodex, codexUnlocked } from '@/ui/screens/codex';
import { createAhead, rememberContent } from './ahead';
import { createDemoPilot } from './autoplay';
import { fixtureContent } from './content';
import { Crew } from './crew';
import { createFallbackChoices } from './debug/choices';
import { reportError } from './debug/error-overlay';
import { createFrameMeter } from './debug/frame-meter';
import { createSwitchLog } from './debug/switch-log';
import { Game, runActions } from './game';
import { generatedContent } from './generated';
import { connectDevices } from './input/devices';
import { InputSource } from './input/source';
import { FixedLoop } from './loop';
import { connectHoverSounds, withSounds } from './menu-sounds';
import { latest, Progress, paintToast, utcDate } from './meta';
import { KeyStore } from './persist';
import { createScreen } from './screen';
import { createStore } from './store';
import { RunTally } from './tally';
import { installTestHooks } from './test-hooks';
import { createTravelCard, withTravelCard } from './travel-card';
import { Coach } from './tutorial/coach';
import { ghostLayer } from './tutorial/ghost-layer';
import { createSeenStore } from './tutorial/seen';
import { connectTutorial, createTutorialStore } from './tutorial/store';
import { cruiseWorld, transitWorld } from './tutorial/world';

const TUNING = {
  /** A longer gap than this between frames means the page was asleep. */
  maxFrameSeconds: 0.25,
};

export interface BootOptions {
  /** `?debug=1`: always use the plain 2D views. */
  debug: boolean;
  /** `?layers=4`: a shorter map, for tests. */
  layers?: number | undefined;
}

export async function bootGame(
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
  options: BootOptions,
): Promise<void> {
  const storage = new KeyStore();
  // One place can unlock several pages at once. The last is the most special, and the book has the rest.
  const announce = latest((key: string) => announceCodex(store, key));
  const progress = new Progress({
    balance: DEFAULT_BALANCE,
    storage,
    tier: pickTier(),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    onUnlock: ({ kind, key }) =>
      kind === 'codex' ? announce(key) : pushToast(store, paintToast(key)),
  });
  effect(() => {
    codexUnlocked.value = progress.codexUnlocked.value;
  });
  const settings = progress.settings.peek();
  const store = createStore(
    progress.quality,
    settings.volumes,
    createControls(settings.bindings, settings.controls),
  );
  const tutorial = createTutorialStore();
  store.tutorial = tutorial;
  const input = new InputSource();
  const seen = createSeenStore(storage.at('seen'));
  const coach = new Coach(transit.transitSim, tutorial, seen, input.devices);
  registerTransitLayer(ghostLayer(coach));
  registerTransitLayer(transitWorld(transit.transitSim, coach));
  registerCruiseLayer(cruiseWorld(coach));
  const { bindings, options: controls } = store.controls;
  effect(() => {
    input.devices.bindings = bindings.value;
    input.devices.options = controls.value;
    // Not on the first run, when both are as they were saved.
    const saved = progress.settings.peek();
    if (saved.bindings !== bindings.value || saved.controls !== controls.value)
      progress.updateSettings({ bindings: bindings.value, controls: controls.value });
  });
  transitions.reducedMotion = settings.reducedMotion;
  const loop = new FixedLoop();
  const audio = createAudio();
  const screen = await createScreen(
    canvas,
    transit.transitSim,
    store.quality.peek(),
    options.debug,
    reportError,
  );
  const balance = DEFAULT_BALANCE;
  const content = rememberContent(
    // The browser test needs a map shorter than the generators make.
    options.layers ? fixtureContent(balance, options.layers) : generatedContent(balance),
  );
  const game = new Game({
    balance,
    transit: transit.transitSim,
    cruise: cruise.cruiseSim,
    content,
    views: screen.views,
    moves: screen.moves,
    audio,
    input,
    loop,
    store,
    tally: new RunTally(),
    crew: new Crew(store, makeRng(Date.now())),
    coach,
    progress,
    bots: {
      // The expert chains swings and works the reel. It thinks longer than the hand-made map is worth.
      transit: () =>
        options.layers
          ? createDemoPilot(transit.transitSim)
          : createDemoPilot(
              transit.transitSim,
              noisyPlayer(PROFILES.expert, makeRng(game.session.run.config.seed)),
            ),
      cruise: () => cruise.createAutopilot(),
    },
    onError: reportError,
  });
  audio.setVolumes(store.volumes.peek());
  Object.assign(store.actions, {
    setQuality: (q) => {
      store.quality.value = progress.setQuality(q);
      screen.setQuality(store.quality.peek());
    },
    setVolumes: (v) => {
      store.volumes.value = v;
      audio.setVolumes(v);
      progress.updateSettings({ volumes: v });
    },
    ...runActions(game, {
      today: () => utcDate(new Date()),
      randomSeed: () => Math.floor(Math.random() * 2 ** 32),
    }),
  } satisfies typeof store.actions);
  Object.assign(
    store.actions,
    withSounds(store.actions, audio, (card) => {
      const cost = game.session.run.offer?.cards[card]?.cost;
      return !!cost && cost.scrap + cost.exotic > 0;
    }),
  );
  connectHoverSounds(ui, audio);
  const travelCard = createTravelCard(document.body);
  Object.assign(
    store.actions,
    withTravelCard(
      store.actions,
      travelCard.show,
      (id) => game.session.map.nodes[id]?.name ?? 'the next star',
      () => ahead.isFlightReady(),
    ),
  );

  connectTutorial(tutorial, coach, (school) =>
    game.startRun(
      {
        seed: Math.floor(Math.random() * 2 ** 32),
        difficulty: 'main',
        length: 'snack',
        reason: 'hungry',
        daily: null,
      },
      { taught: true, school },
    ),
  );

  store.suggestedTrip = progress.suggestedTrip;
  store.saved = { run: progress.savedRun, resume: () => game.resumeRun() };
  mountUi(ui, store);
  const updateChoices = createFallbackChoices(ui, game, store);
  const devices = connectDevices(
    canvas,
    input.devices,
    () => game.isFlying && coach.sharesControls,
  );

  const resize = () =>
    screen.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', resize);
  resize();

  // Browsers only allow sound after a gesture.
  const wakeAudio = () => void audio.init().catch(reportError);
  window.addEventListener('pointerdown', wakeAudio, true);
  window.addEventListener('keydown', wakeAudio, true);
  const pauseFlight = () => {
    if (game.isFlying) game.pause(true);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseFlight();
  });
  // Another window in front leaves the page visible but takes the keys away.
  window.addEventListener('blur', pauseFlight);

  const ahead = createAhead({
    content,
    flight: screen.views.cruise,
    system: screen.views.transit,
    underway: () => (screen.moves.active || game.isLoading ? null : game.cruiseState),
    rehearsals: screen.rehearsals,
    session: () => (game.hasRun ? game.session : null),
    onError: reportError,
  });
  const hooks = installTestHooks(game, input);
  const meter = createFrameMeter(screen.stats);
  // Players read these lines out to us, so they go to the console of the finished game too.
  const switches = createSwitchLog((line) => console.info(line));
  const frame: FrameInfo = { alpha: 0, dt: 0, time: 0 };
  let last = performance.now();
  const onFrame = (now: number) => {
    requestAnimationFrame(onFrame);
    const passed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(TUNING.maxFrameSeconds, passed);
    last = now;
    try {
      devices.poll();
      const isRunning = !store.paused.peek() && !hooks.isManual();
      if (isRunning) frame.alpha = game.advance(dt);
      else if (hooks.isManual()) frame.alpha = 1;
      frame.dt = store.paused.peek() ? 0 : dt;
      frame.time += frame.dt;
      game.frame(frame);
      updateChoices();
      screen.render(frame, game.mode);
      ahead.step(game.mode);
      travelCard.frame(game.isLoading);
      const isMoving = game.isLoading || screen.moves.active;
      meter.frame(passed, loop.pace, switches(passed * 1000, game.mode, isMoving));
    } catch (error) {
      reportError(error);
    }
  };
  game.go('title');
  requestAnimationFrame(onFrame);
  hooks.ready = true;
}
