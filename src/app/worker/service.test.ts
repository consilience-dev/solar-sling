import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts';
import type { GenKit } from './engine';
import { type StartHost, serve, sliceHost, type WorkerLike, workerHost } from './host';
import { type RunSummary, systemKey, systemRequest } from './plan';
import type { GenReply, GenRequest } from './protocol';
import { StageService } from './service';
import { fakeKit, testMap } from './testing';

const HOME: RunSummary = { phase: 'transit', nodeId: 0, targetNodeId: -1, w: 0.3 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A worker on this thread. Messages are copied and arrive later, as with a real one. */
function fakeWorker(kit: GenKit): WorkerLike {
  const port: Parameters<typeof serve>[1] = {
    onmessage: null,
    postMessage: (reply: GenReply) => {
      const data = structuredClone(reply);
      setTimeout(() => outside.onmessage?.call(outside as Worker, { data } as MessageEvent));
    },
  };
  const outside: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (message: GenRequest) => {
      const data = structuredClone(message);
      setTimeout(() => port.onmessage?.({ data } as MessageEvent<GenRequest>));
    },
    terminate: () => {
      outside.onmessage = null;
      port.onmessage = null;
    },
  };
  serve(kit, port);
  return outside;
}

function setup(over: { kit?: GenKit; hosts?: StartHost[]; onChange?: () => void } = {}) {
  const kit = over.kit ?? fakeKit();
  const service = new StageService({
    balance: DEFAULT_BALANCE,
    kit,
    hosts: over.hosts ?? [sliceHost(kit)],
    onChange: over.onChange,
  });
  return { service, map: testMap(), kit };
}

/** A host too slow to ever answer. */
const stuck: StartHost = () => ({ kind: 'slices', send: () => {}, dispose: () => {} });

describe('StageService', () => {
  it('hands out stages, legs and gains once they are ready', () => {
    const onChange = vi.fn();
    const { service, map } = setup({ onChange });
    service.begin(map, HOME);
    expect(service.stage(1, 0.6)).toBeNull();
    expect(service.aceGainOf(1)).toBeNull();
    vi.runAllTimers();
    const stage = service.stage(1, 0.6)!;
    expect(stage.source).toBe('certified');
    expect(service.aceGainOf(1)).toBe(stage.certificate!.ace!.dw);
    expect(service.leg(0).fromNode).toBe(0);
    // Home and three candidates.
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it('starts at home without waiting, and learns its ace gain later', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    const home = service.stage(0, 0.3);
    expect(home?.source).toBe('scripted');
    expect(service.aceGainOf(0)).toBeNull();
    service.update(HOME);
    vi.runAllTimers();
    expect(service.aceGainOf(0)).toBeGreaterThan(0);
    expect(service.stage(0, 0.3)).toBe(home);
  });

  it('works again after dispose', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    service.dispose();
    service.begin(map, HOME);
    vi.runAllTimers();
    expect(service.report().host).toBe('slices');
    expect(service.stage(1, 0.6)?.source).toBe('certified');
  });

  it('makes a leg at once when it is asked for early', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    const leg = service.leg(0);
    vi.runAllTimers();
    expect(service.leg(0)).toBe(leg);
  });

  it('gives the same stages in a worker and in time slices', () => {
    const texts = [
      (kit: GenKit) => sliceHost(kit),
      (kit: GenKit) => workerHost(() => fakeWorker(kit)),
    ].map((host) => {
      const kit = fakeKit();
      const { service, map } = setup({ kit, hosts: [host(kit)] });
      service.begin(map, HOME);
      vi.runAllTimers();
      return JSON.stringify([service.stage(0, 0.3), service.stage(1, 0.6), service.leg(0)]);
    });
    expect(texts[1]).toBe(texts[0]);
  });

  it('gives a worker 3 s to start, then uses slices', () => {
    const start = (ms: number) => {
      const kit = fakeKit();
      const worker = fakeWorker(kit);
      const late: WorkerLike = {
        onmessage: null,
        onerror: null,
        terminate: worker.terminate,
      } as never;
      late.postMessage = (message: GenRequest) => {
        setTimeout(() => {
          worker.onmessage = late.onmessage;
          worker.postMessage(message);
        }, ms);
      };
      const hosts = [workerHost(() => late), sliceHost(kit)];
      const { service, map } = setup({ kit, hosts });
      service.begin(map, HOME);
      vi.runAllTimers();
      expect(service.report().prepared.length).toBeGreaterThan(0);
      return service.report().host;
    };
    expect([start(2500), start(3500)]).toEqual(['worker', 'slices']);
  });

  it('uses the hand-checked layout after a second of waiting, and keeps it', () => {
    const { service, map } = setup({ hosts: [stuck] });
    service.begin(map, HOME);
    vi.advanceTimersByTime(10_000);
    // The wait starts when the player gets there, not when the work was ordered.
    expect(service.stage(1, 0.6)).toBeNull();
    vi.advanceTimersByTime(900);
    expect(service.stage(1, 0.6)).toBeNull();
    vi.advanceTimersByTime(200);
    const stage = service.stage(1, 0.6)!;
    expect(stage).toMatchObject({ source: 'late', certificate: null, spec: { name: 'fallback' } });
    expect(service.stage(1, 0.6)).toBe(stage);
    expect(service.aceGainOf(1)).toBeNull();
    expect(service.report().stages).toMatchObject({ certified: 0, late: 1 });
    service.dispose();
  });

  it('prefers a layout proven for a neighbouring speed when time runs out', () => {
    let send: Parameters<StartHost>[0] = () => {};
    const kit = fakeKit();
    const { service, map } = setup({
      kit,
      hosts: [
        (onReply) => {
          send = onReply;
          return { kind: 'slices', send: () => {}, dispose: () => {} };
        },
      ],
    });
    service.begin(map, HOME);
    const steps = kit.system(systemRequest(map, 1, 3, DEFAULT_BALANCE), DEFAULT_BALANCE);
    let step = steps.next();
    while (!step.done) step = steps.next();
    const key = systemKey(map.nodes[1]!, 3);
    send({ type: 'system', run: 1, key, nodeId: 1, ms: 1, ...step.value });
    expect(service.stage(1, 0.6)).toBeNull();
    vi.advanceTimersByTime(1100);
    expect(service.stage(1, 0.6)).toMatchObject({ source: 'nearby', spec: step.value.spec });
    service.dispose();
  });

  it('does not wait for a stage whose generator failed', () => {
    const kit: GenKit = {
      ...fakeKit(),
      // biome-ignore lint/correctness/useYield: it fails before it can pause.
      *system() {
        throw new Error('broken');
      },
    };
    const { service, map } = setup({ kit });
    service.begin(map, HOME);
    vi.runAllTimers();
    expect(service.stage(1, 0.6)?.source).toBe('late');
    expect(service.report().errors[0]).toContain('broken');
  });

  it('keeps the first answer for a node when the ship comes back at another speed', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    vi.runAllTimers();
    const first = service.stage(1, 0.6);
    expect(service.stage(1, 2)).toBe(first);
  });

  it('certifies again for another arrival speed and uses the lower gain meanwhile', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    vi.runAllTimers();

    service.update({ ...HOME, phase: 'map', w: 0.9 });
    expect(service.stage(1, 0.9)).toBeNull();
    // Prepared for the expected 0.6 while the ship was still at home.
    expect(service.aceGainOf(1)).toBeGreaterThan(0);
    vi.runAllTimers();
    expect(service.stage(1, 0.9)?.certificate?.wIn).toBe(0.875);
  });

  it('ignores replies to an earlier run', () => {
    const replies: ((reply: GenReply) => void)[] = [];
    const host: StartHost = (onReply) => {
      replies.push(onReply);
      return { kind: 'worker', send: () => {}, dispose: () => {} };
    };
    const { service, map } = setup({ hosts: [host] });
    service.begin(map, HOME);
    service.begin(map, HOME);
    replies[0]!({ type: 'error', run: 1, key: 'system:0:sunlike:1:start', message: 'old' });
    expect(service.report().errors).toEqual([]);
    expect(service.stage(1, 0.6)).toBeNull();
  });

  it('forgets stages two layers behind', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    vi.runAllTimers();
    service.stage(0, 0.3);
    const leg = service.leg(0);
    service.update({ ...HOME, nodeId: 1, w: 0.6 });
    expect(service.leg(0)).toBe(leg);
    service.update({ ...HOME, nodeId: 4, w: 0.9 });
    expect(service.aceGainOf(0)).toBeNull();
    expect(service.leg(0)).not.toBe(leg);
    vi.runAllTimers();
  });
});

describe('hosts', () => {
  const failing: [string, (kit: GenKit) => StartHost][] = [
    [
      'cannot be created',
      () =>
        workerHost(() => {
          throw new Error('blocked');
        }),
    ],
    [
      'fails to load',
      () =>
        workerHost(() => {
          const worker: WorkerLike = {
            onmessage: null,
            onerror: null,
            postMessage: () => {},
            terminate: () => {},
          };
          setTimeout(() => worker.onerror?.call(worker as Worker, {} as ErrorEvent), 50);
          return worker;
        }),
    ],
    [
      'never answers',
      () =>
        workerHost(() => ({
          onmessage: null,
          onerror: null,
          postMessage: () => {},
          terminate: () => {},
        })),
    ],
    [
      'breaks halfway',
      (kit) =>
        workerHost(() => {
          const worker = fakeWorker(kit);
          setTimeout(() => worker.onerror?.call(worker as Worker, {} as ErrorEvent), 2);
          return worker;
        }),
    ],
  ];
  it.each(failing)('go on in time slices when the worker %s', (_, broken) => {
    const kit = fakeKit();
    const { service, map } = setup({ kit, hosts: [broken(kit), sliceHost(kit)] });
    service.begin(map, HOME);
    vi.runAllTimers();
    expect(service.report().host).toBe('slices');
    expect(service.stage(2, 0.6)?.source).toBe('certified');
    expect(service.stage(1, 0.6)?.source).toBe('certified');
  });

  it('leaves a gap between slices and sleeps when there is no work', () => {
    const { service, map } = setup();
    service.begin(map, HOME);
    vi.runAllTimers();
    expect(vi.getTimerCount()).toBe(0);
  });
});
