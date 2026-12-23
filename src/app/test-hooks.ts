import type { GameMode, RunConfig, RunState } from '@/contracts';
import { DMATH_GOLDEN, type DmathHashes, hashDmath } from '@/core/determinism';
import type { Game } from './game';
import type { GameTape, InputSource } from './input/source';
import type { FlightInput, SlingInput } from './input/state';
import type { ServiceReport } from './worker/service';

/** What `state()` returns. Plain JSON. */
export interface StateSummary {
  mode: GameMode;
  /** Modes entered since the run began, in order. */
  visited: GameMode[];
  choosingLane: boolean;
  run:
    | (Pick<
        RunState,
        'config' | 'status' | 'phase' | 'layer' | 'nodeId' | 'w' | 'res' | 'score' | 'offer'
      > & { stages: number; layers: number; routes: number[] })
    | null;
  transit: {
    t: number;
    x: number;
    y: number;
    w: number;
    mode: number;
    outcome: string | null;
  } | null;
  cruise: { t: number; x: number; y: number; z: number; w: number; outcome: string | null } | null;
}

export type Choice = { node: number } | { lane: number } | { card: number | null };

/** Driving surface for end-to-end tests, exposed as `window.__sling`. */
export interface SlingHooks {
  ready: boolean;
  mode(): GameMode;
  state(): StateSummary;
  /** Same as `state()`. */
  getState(): StateSummary;
  /** Takes over the clock and advances `n` ticks without drawing. `resume()` hands the clock back. */
  step(n: number): void;
  resume(): void;
  isManual(): boolean;
  /** Merges into the input used from now on. Null gives control back to the player. */
  setInput(input: Partial<SlingInput & FlightInput> | null): void;
  playTape(tape: GameTape): void;
  /** Input of the run so far, in the form `playTape` takes. */
  recording(): Required<GameTape>;
  startRun(config?: Partial<RunConfig>): void;
  choose(choice: Choice): void;
  autoplay(on: boolean): void;
  /** How the background prepares the stages of this run. Null with the hand-made systems. */
  preparation(): ServiceReport | null;
  /** Reloads the page into the shot harness. */
  loadShot(id: string): void;
  /** Hashes of core/dmath in this browser, and the values every engine must give. */
  dmathHashes(): { got: DmathHashes; want: DmathHashes };
}

declare global {
  interface Window {
    __sling?: SlingHooks;
  }
}

const DEFAULT_RUN: RunConfig = {
  seed: 1,
  difficulty: 'main',
  length: 'snack',
  reason: 'hungry',
  daily: null,
};

export function summarize(game: Game): StateSummary {
  const { transitState: t, cruiseState: c } = game;
  const session = game.hasRun ? game.session : null;
  return {
    mode: game.mode,
    visited: [...game.visited],
    choosingLane: game.isChoosingLane,
    run: session && {
      config: session.run.config,
      status: session.run.status,
      phase: session.run.phase,
      layer: session.run.layer,
      nodeId: session.run.nodeId,
      w: session.run.w,
      res: { ...session.run.res },
      score: session.run.score,
      offer: session.run.offer,
      stages: session.run.history.length,
      layers: session.map.layers.length,
      routes: session.map.edges.filter((e) => e.from === session.run.nodeId).map((e) => e.to),
    },
    transit: t && { t: t.t, x: t.x, y: t.y, w: t.w, mode: t.mode, outcome: t.outcome },
    cruise: c && { t: c.t, x: c.x, y: c.y, z: c.z, w: c.w, outcome: c.outcome },
  };
}

export function installTestHooks(game: Game, input: InputSource): SlingHooks {
  let manual = false;
  const hooks: SlingHooks = {
    ready: false,
    mode: () => game.mode,
    state: () => summarize(game),
    getState: () => summarize(game),
    step(n) {
      manual = true;
      for (let i = 0; i < n; i++) game.tick();
      // Nobody waits for a camera move that began in these ticks, so it must not hide the stage.
      game.deps.moves.skip(true);
    },
    resume() {
      manual = false;
    },
    isManual: () => manual,
    setInput: (partial) => input.script(partial),
    playTape: (tape) => input.play(tape),
    recording: () => input.recording(),
    startRun: (config = {}) => game.startRun({ ...DEFAULT_RUN, ...config }),
    choose(choice) {
      if ('node' in choice) game.chooseDestination(choice.node);
      else if ('lane' in choice) game.chooseLane(choice.lane);
      else game.chooseUpgrade(choice.card);
    },
    autoplay(on) {
      game.autoplay = on;
    },
    preparation: () => game.deps.content.report?.() ?? null,
    loadShot(id) {
      window.location.search = `?shot=${encodeURIComponent(id)}`;
    },
    dmathHashes: () => ({ got: hashDmath(), want: DMATH_GOLDEN }),
  };
  window.__sling = hooks;
  return hooks;
}
