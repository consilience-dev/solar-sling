import type { GameEvent } from '@/contracts/events';
import type { RegionId } from '@/contracts/galaxy';
import type { AudioApi, GameMode } from '@/contracts/view';
import type { CrossingSound } from './crossing';
import { AudioEngine, type Volumes } from './engine';
import type { FlightParams } from './layers';
import type { Medal, UiSound } from './sfx';

export type { CrossingSound } from './crossing';
export type { FlightParams } from './layers';
export type { Medal, UiSound } from './sfx';

const TUNING = { tickMs: 40 };

/** The shared contract plus what the music and the menus need. */
export interface GameAudio extends AudioApi {
  /**
   * Pass `dwBest` while tethered, so the hum peaks at the true best moment to let go, and `pace`
   * (sim seconds per real second), so spin clicks and music keep up with the game clock.
   */
  setParams(p: FlightParams): void;
  /** On every frame of a crossing between two stars, and once with null after it. */
  setCrossing(sound: Readonly<CrossingSound> | null): void;
  playUi(name: UiSound): void;
  /** A lamp passed on the way into a ring: `step` 0 is the farthest out, `side` -1 left to 1 right. */
  playLamp(step: number, side: number): void;
  /** Stage-end sting: 1 bronze, 2 silver, 3 gold. 0 is silent. */
  playMedal(medal: Medal): void;
  /** Region the ship is in; picks the key and mood of the music from the next bar. */
  setRegion(region: RegionId): void;
  /** Run seed. The same seed always plays the same music. */
  setSeed(seed: number): void;
}

/** Safe to call anywhere; makes no sound and touches no browser API until `init`. */
export function createAudio(): GameAudio {
  let ctx: AudioContext | null = null;
  let engine: AudioEngine | null = null;
  let paused = false;
  // Settings made before init, applied once the engine exists.
  let mode: GameMode = 'boot';
  let region: RegionId = 'localArm';
  let seed = 1;
  let volumes: Volumes = { master: 1, music: 1, sfx: 1 };

  /**
   * Plays only when the game wants sound and the page is visible. Not awaited: a browser that
   * blocks autoplay leaves `resume()` pending, and the next gesture or visibility change retries.
   */
  const sync = () => {
    if (!ctx) return;
    const done = paused || document.hidden ? ctx.suspend() : ctx.resume();
    done.catch(() => {});
  };

  const start = () => {
    if (typeof AudioContext === 'undefined') return;
    ctx = new AudioContext({ latencyHint: 'interactive' });
    engine = new AudioEngine(ctx);
    engine.setVolumes(volumes);
    engine.setSeed(seed);
    engine.setRegion(region);
    engine.setMode(mode);
    document.addEventListener('visibilitychange', sync);
    setInterval(() => {
      if (ctx?.state === 'running') engine?.tick();
    }, TUNING.tickMs);
    sync();
  };

  return {
    async init() {
      if (ctx) sync();
      else start();
    },
    setVolumes(v) {
      volumes = { ...v };
      engine?.setVolumes(v);
    },
    setMode(m) {
      mode = m;
      engine?.setMode(m);
    },
    setRegion(r) {
      region = r;
      engine?.setRegion(r);
    },
    setSeed(s) {
      seed = s;
      engine?.setSeed(s);
    },
    playUi(name) {
      if (ctx?.state === 'running') engine?.playUi(name);
    },
    playLamp(step, side) {
      if (ctx?.state === 'running') engine?.playLamp(step, side);
    },
    playMedal(medal) {
      if (ctx?.state === 'running') engine?.playMedal(medal);
    },
    handleEvents(events: readonly GameEvent[]) {
      if (events.length > 0 && ctx?.state === 'running') engine?.handleEvents(events);
    },
    setParams(p: FlightParams) {
      if (ctx?.state === 'running') engine?.setParams(p);
    },
    setCrossing(sound) {
      if (ctx?.state === 'running') engine?.setCrossing(sound);
    },
    suspend() {
      paused = true;
      void sync();
    },
    resume() {
      paused = false;
      void sync();
    },
  };
}
