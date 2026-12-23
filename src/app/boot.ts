import { createAudio } from '@/audio';
import { noisyPlayer, PROFILES } from '@/bots';
import type { BalanceConfig, FrameInfo } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { makeRng } from '@/core';
import { defaultQuality, pickTier } from '@/render/core';
import { registerTransitLayer } from '@/render/transit/layers';
import { cruise, transit } from '@/sim';
import { mountUi } from '@/ui';
import { createDemoPilot } from './autoplay';
import { type ContentSource, fixtureContent } from './content';
import { Crew } from './crew';
import { createFallbackChoices } from './debug/choices';
import { reportError } from './debug/error-overlay';
import { createFrameMeter } from './debug/frame-meter';
import { Game, runActions } from './game';
import { connectDevices } from './input/devices';
import { InputSource } from './input/source';
import { FixedLoop } from './loop';
import { preparedContent } from './prepared';
import { createScreen } from './screen';
import { createStore } from './store';
import { RunTally } from './tally';
import { installTestHooks } from './test-hooks';
import { Coach } from './tutorial/coach';
import { ghostLayer } from './tutorial/ghost-layer';
import { createSeenStore } from './tutorial/seen';
import { connectTutorial, createTutorialStore } from './tutorial/store';
import { createStageService } from './worker';

const TUNING = {
  /** A longer gap than this between frames means the page was asleep. */
  maxFrameSeconds: 0.25,
};

export interface BootOptions {
  /** `?debug=1`: always use the plain 2D views. */
  debug: boolean;
  /** `?layers=4`: a shorter map, for tests. */
  layers?: number | undefined;
  /** `?content=fixtures`: the hand-made systems, for tests. */
  fixtures?: boolean;
}

/** The generators do not make maps as short as the browser test needs. */
const contentFor = ({ layers, fixtures }: BootOptions, balance: BalanceConfig): ContentSource =>
  fixtures || layers
    ? fixtureContent(balance, layers)
    : preparedContent(balance, (onChange) => createStageService(balance, onChange));

export async function bootGame(
  canvas: HTMLCanvasElement,
  ui: HTMLElement,
  options: BootOptions,
): Promise<void> {
  const store = createStore(defaultQuality(pickTier()));
  const tutorial = createTutorialStore();
  store.tutorial = tutorial;
  const coach = new Coach(transit.transitSim, tutorial, createSeenStore());
  registerTransitLayer(ghostLayer(coach));
  const input = new InputSource();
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
  const game = new Game({
    balance,
    transit: transit.transitSim,
    cruise: cruise.cruiseSim,
    content: contentFor(options, balance),
    views: screen.views,
    moves: screen.moves,
    audio,
    input,
    loop,
    store,
    tally: new RunTally(),
    crew: new Crew(store, makeRng(Date.now())),
    coach,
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
    ...runActions(game, {
      today: () => new Date().toISOString().slice(0, 10),
      randomSeed: () => Math.floor(Math.random() * 2 ** 32),
    }),
    setQuality: (q) => {
      store.quality.value = { ...store.quality.peek(), ...q };
      screen.setQuality(store.quality.peek());
    },
    setVolumes: (v) => {
      store.volumes.value = v;
      audio.setVolumes(v);
    },
  } satisfies typeof store.actions);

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

  mountUi(ui, store);
  const updateChoices = createFallbackChoices(ui, game, store);
  const devices = connectDevices(canvas, input.devices, () => game.isFlying);

  const resize = () =>
    screen.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', resize);
  resize();

  // Browsers only allow sound after a gesture.
  const wakeAudio = () => void audio.init().catch(reportError);
  window.addEventListener('pointerdown', wakeAudio, true);
  window.addEventListener('keydown', wakeAudio, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.isFlying) game.pause(true);
  });

  const hooks = installTestHooks(game, input);
  const meter = createFrameMeter(screen.stats);
  const frame: FrameInfo = { alpha: 0, dt: 0, time: 0 };
  let last = performance.now();
  const onFrame = (now: number) => {
    requestAnimationFrame(onFrame);
    const dt = Math.min(TUNING.maxFrameSeconds, Math.max(0, (now - last) / 1000));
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
      meter.frame(dt, loop.pace);
    } catch (error) {
      reportError(error);
    }
  };
  game.go('title');
  requestAnimationFrame(onFrame);
  hooks.ready = true;
}
