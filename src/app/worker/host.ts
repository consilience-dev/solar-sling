import { GenEngine, type GenKit } from './engine';
import type { GenReply, GenRequest } from './protocol';

const TUNING = {
  /** Work per turn on the main thread, and the pause that leaves the rest of each frame to the game. */
  sliceMs: 4,
  sliceGapMs: 12,
  /** Work per turn in the worker, between looks at the message queue. */
  workerSliceMs: 30,
  /**
   * A worker that has not started after this many beats never will, for example because the page forbids it.
   * Beats and not one long timer, because the page is often busy for seconds when a run starts. One beat
   * passes in that time, and the worker's first message still gets its turn before the next.
   */
  startBeats: 30,
  beatMs: 100,
};

/** Something that runs a GenEngine. */
export interface GenHost {
  readonly kind: 'worker' | 'slices';
  send(message: GenRequest): void;
  dispose(): void;
}

export type StartHost = (onReply: (reply: GenReply) => void, onFail: () => void) => GenHost;

/** Runs an engine on this thread, a slice at a time, and only while there is work. */
export function pump(
  engine: GenEngine,
  sliceMs: number,
  gapMs: number,
): { wake(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const turn = () => {
    timer = null;
    engine.run(sliceMs);
    wake();
  };
  const wake = () => {
    if (timer === null && engine.isBusy) timer = setTimeout(turn, gapMs);
  };
  return {
    wake,
    stop: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

/** The fallback where no worker can load: the same engine in small slices between frames. */
export const sliceHost =
  (kit: GenKit): StartHost =>
  (onReply) => {
    const engine = new GenEngine(kit, onReply, () => performance.now());
    const loop = pump(engine, TUNING.sliceMs, TUNING.sliceGapMs);
    return {
      kind: 'slices',
      send(message) {
        // A worker gets a copy too. Without it, later changes to the map would reach running jobs.
        engine.receive(structuredClone(message));
        loop.wake();
      },
      dispose: loop.stop,
    };
  };

/** The part of `Worker` that is used here, so that tests can stand in for it. */
export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

/** Runs the engine in a worker. Calls `onFail` once if it cannot start or if it breaks later. */
export const workerHost =
  (create: () => WorkerLike): StartHost =>
  (onReply, onFail) => {
    const worker = create();
    let isDone = false;
    const stop = () => {
      isDone = true;
      clearTimeout(timer);
      worker.terminate();
    };
    const fail = () => {
      if (isDone) return;
      stop();
      onFail();
    };
    let beats = 0;
    const beat = () => {
      if (++beats > TUNING.startBeats) fail();
      else timer = setTimeout(beat, TUNING.beatMs);
    };
    let timer = setTimeout(beat, TUNING.beatMs);
    worker.onerror = (event) => {
      event.preventDefault?.();
      fail();
    };
    worker.onmessage = ({ data }: MessageEvent<GenReply>) => {
      if (isDone) return;
      clearTimeout(timer);
      onReply(data);
    };
    return { kind: 'worker', send: (message) => worker.postMessage(message), dispose: stop };
  };

/** Connects an engine to the worker's own message port. */
export function serve(
  kit: GenKit,
  port: {
    postMessage(reply: GenReply): void;
    onmessage: ((event: MessageEvent<GenRequest>) => void) | null;
  },
): void {
  const engine = new GenEngine(
    kit,
    (reply) => port.postMessage(reply),
    () => performance.now(),
  );
  const loop = pump(engine, TUNING.workerSliceMs, 0);
  port.onmessage = ({ data }) => {
    engine.receive(data);
    loop.wake();
  };
  port.postMessage({ type: 'ready' });
}
