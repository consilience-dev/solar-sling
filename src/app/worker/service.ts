import type {
  ArchetypeId,
  BalanceConfig,
  Certificate,
  GalaxyMap,
  LegSpec,
  SystemSpec,
} from '@/contracts';
import type { GenKit } from './engine';
import type { GenHost, StartHost } from './host';
import { bucketOf, legKey, planJobs, type RunSummary, systemKey, systemRequest } from './plan';
import type { GenReply, Job } from './protocol';

const TUNING = {
  /** Longest "plotting course" wait before another layout is used. */
  maxWaitMs: 1000,
  /** How many speed buckets away a proven layout may be to stand in for a missing one. */
  nearbyBuckets: 2,
  /** Finished stages this many layers behind the ship are dropped. */
  layersKept: 2,
};

export interface Stage {
  spec: SystemSpec;
  /** Null when the stage was not ready in time, and for the home system. */
  certificate: Certificate | null;
  /**
   * `scripted`: the home system, which has only one layout. `certified`: a generated layout with its proof. `fallback`: no layout passed, so this is the
   * hand-checked one. `nearby`: the player got there first, so this is a layout that was
   * proven for a neighbouring speed. `late`: the same, but the hand-checked layout, because there was none.
   */
  source: 'scripted' | 'certified' | 'fallback' | 'nearby' | 'late';
}

/** One finished certificate, for reports. */
export interface Preparation {
  archetype: ArchetypeId;
  ms: number;
  attempts: number;
  usedFallback: boolean;
  /** False when even the fallback did not pass the certificate. */
  ok: boolean;
}

export interface ServiceReport {
  host: GenHost['kind'] | 'none';
  /** Stages the player entered, by source. */
  stages: Record<Stage['source'], number>;
  prepared: Preparation[];
  errors: string[];
}

export interface ServiceOptions {
  balance: BalanceConfig;
  kit: GenKit;
  /** Ways to run the engine, best first. The next one takes over when one fails. */
  hosts: readonly StartHost[];
  /** A new certificate arrived: closed routes can be worked out again. */
  onChange?: () => void;
  /** Milliseconds. Tests pass their own. */
  now?: () => number;
}

/**
 * Prepares stages ahead of the player and hands them out.
 *
 * Call `begin` when a run starts and `update` after every change of phase, of destination or of the map.
 */
export class StageService {
  private host: GenHost | null = null;
  private nextHost = 0;
  private map: GalaxyMap | null = null;
  private run: RunSummary | null = null;
  private readonly systems = new Map<string, { nodeId: number; stage: Stage }>();
  private readonly legs = new Map<string, LegSpec>();
  /** Stages the player has seen. They never change again, for example on a second try at the finale. */
  private readonly entered = new Map<number, Stage>();
  private readonly failed = new Set<string>();
  /** When the player started waiting for a stage, by node. */
  private readonly firstAsked = new Map<number, number>();
  private runId = 0;
  private log: Omit<ServiceReport, 'host'> = emptyLog();

  private readonly now: () => number;

  constructor(private readonly options: ServiceOptions) {
    this.now = options.now ?? (() => performance.now());
  }

  begin(map: GalaxyMap, run: RunSummary): void {
    this.reset();
    this.map = map;
    this.run = { ...run };
    if (this.host) this.sendInit(this.host);
    else this.startHost();
    this.request();
  }

  update(run: RunSummary): void {
    const { map } = this.current();
    this.run = { ...run };
    this.forget(map.nodes[run.nodeId]!.layer - TUNING.layersKept);
    this.request();
  }

  /**
   * The stage for a ship entering with rapidity `w` (see `RunSummary.w`), or null while it is still being prepared: ask again
   * on the next frame and show "plotting course". After a second of asking the answer is a layout proven
   * for a neighbouring speed, else the hand-checked one. The first answer for a node is final.
   */
  stage(nodeId: number, w: number): Stage | null {
    const seen = this.entered.get(nodeId);
    if (seen) return seen;
    if (this.current().map.nodes[nodeId]!.layer === 0) {
      return this.enter(nodeId, { ...this.lateStage(nodeId, w), source: 'scripted' });
    }
    const key = this.keyOf(nodeId, w);
    if (this.failed.has(key)) return this.enter(nodeId, this.lateStage(nodeId, w));
    const found = this.systems.get(key);
    if (found) return this.enter(nodeId, found.stage);
    if (!this.hasWaited(nodeId)) return null;
    return this.enter(nodeId, this.nearbyStage(nodeId, w) ?? this.lateStage(nodeId, w));
  }

  /** The course flown from `fromNode`. Legs take about a millisecond, so a missing one is made at once. */
  leg(fromNode: number): LegSpec {
    const { kit, balance } = this.options;
    const key = legKey(fromNode);
    const leg = this.legs.get(key) ?? kit.leg(this.current().map, fromNode, balance);
    this.legs.set(key, leg);
    return leg;
  }

  /**
   * Certified best gain of a node, or null while unknown. Uses the certificate for the current speed, else
   * the one for the nearest lower speed.
   *
   * For closed routes. Do not give it to the lifeline rule: what is known by then depends on how fast the
   * device is, and the same seed must give the same map. The rule's own estimate is the least a certified
   * layout can offer, so it errs toward helping.
   */
  aceGainOf = (nodeId: number): number | null => {
    const { map, run } = this;
    if (!map || !run) return null;
    const certificate = this.entered.get(nodeId)?.certificate ?? this.nearest(nodeId, run.w);
    if (!certificate) return null;
    return certificate.ace?.dw ?? 0;
  };

  /** The certificate of a stage the player has entered. */
  certificateOf(nodeId: number): Certificate | null {
    return this.entered.get(nodeId)?.certificate ?? null;
  }

  report(): ServiceReport {
    return structuredClone({ host: this.host?.kind ?? 'none', ...this.log });
  }

  dispose(): void {
    this.reset();
    this.map = null;
    this.host?.dispose();
    this.host = null;
    this.nextHost = 0;
  }

  private reset(): void {
    for (const store of [this.systems, this.legs, this.entered, this.failed, this.firstAsked])
      store.clear();
    this.runId++;
    this.log = emptyLog();
  }

  private forget(layer: number): void {
    const isOld = (nodeId: number) => this.map!.nodes[nodeId]!.layer <= layer;
    for (const [key, { nodeId }] of this.systems) if (isOld(nodeId)) this.systems.delete(key);
    for (const [key, leg] of this.legs) if (isOld(leg.fromNode)) this.legs.delete(key);
    for (const nodeId of this.entered.keys()) if (isOld(nodeId)) this.entered.delete(nodeId);
  }

  private keyOf(nodeId: number, w: number): string {
    return systemKey(this.map!.nodes[nodeId]!, bucketOf(w, this.options.balance));
  }

  private request(): void {
    const { map, run } = this;
    if (!map || !run) return;
    const jobs = planJobs(map, run, this.options.balance).filter((job) => !this.isSettled(job));
    this.host?.send({ type: 'prepare', map, jobs });
  }

  private isSettled(job: Job): boolean {
    if (this.failed.has(job.key)) return true;
    if (job.kind === 'leg') return this.legs.has(job.key);
    // The home system is entered before its certificate is ready, and its ace gain is still wanted.
    const seen = this.entered.get(job.request.node.id);
    return this.systems.has(job.key) || (seen !== undefined && seen.source !== 'scripted');
  }

  private startHost(): void {
    this.host = null;
    const { hosts } = this.options;
    while (!this.host && this.nextHost < hosts.length) {
      const start = hosts[this.nextHost++]!;
      try {
        this.host = start(
          (reply) => this.receive(reply),
          () => {
            this.startHost();
            this.request();
          },
        );
        this.sendInit(this.host);
      } catch (error) {
        this.log.errors.push(String(error));
        this.host = null;
      }
    }
  }

  private sendInit(host: GenHost): void {
    host.send({ type: 'init', run: this.runId, balance: this.options.balance });
  }

  private receive(reply: GenReply): void {
    // Replies to an earlier run can still be on their way.
    if (!('run' in reply) || reply.run !== this.runId) return;
    if (reply.type === 'leg') {
      // The first copy stays: the player may already be flying it.
      if (!this.legs.has(reply.key)) this.legs.set(reply.key, reply.leg);
    } else if (reply.type === 'error') {
      this.failed.add(reply.key);
      this.log.errors.push(`${reply.key}: ${reply.message}`);
    } else {
      const { nodeId, spec, certificate, usedFallback, attempts, ms } = reply;
      const source = usedFallback ? 'fallback' : 'certified';
      this.systems.set(reply.key, { nodeId, stage: { spec, certificate, source } });
      this.log.prepared.push({
        archetype: spec.archetype,
        ms,
        attempts,
        usedFallback,
        ok: certificate.ok,
      });
    }
    if (reply.type === 'system') this.options.onChange?.();
  }

  private nearest(nodeId: number, w: number): Certificate | null {
    const { balance } = this.options;
    const node = this.map!.nodes[nodeId]!;
    for (let bucket = bucketOf(w, balance); bucket >= 0; bucket--) {
      const found = this.systems.get(systemKey(node, bucket));
      if (found) return found.stage.certificate;
    }
    return null;
  }

  /** The proven layout whose speed is closest. */
  private nearbyStage(nodeId: number, w: number): Stage | null {
    const node = this.map!.nodes[nodeId]!;
    const bucket = bucketOf(w, this.options.balance);
    for (let step = 1; step <= TUNING.nearbyBuckets; step++) {
      for (const other of [bucket - step, bucket + step]) {
        const stage = this.systems.get(systemKey(node, other))?.stage;
        if (stage?.certificate?.ok) return { ...stage, source: 'nearby' };
      }
    }
    return null;
  }

  private lateStage(nodeId: number, w: number): Stage {
    const { balance, kit } = this.options;
    const request = systemRequest(this.map!, nodeId, bucketOf(w, balance), balance);
    return { spec: kit.fallback(request, balance), certificate: null, source: 'late' };
  }

  private enter(nodeId: number, stage: Stage): Stage {
    this.entered.set(nodeId, stage);
    this.log.stages[stage.source]++;
    return stage;
  }

  /** True once `maxWaitMs` has passed since the stage was first asked for. */
  private hasWaited(nodeId: number): boolean {
    const now = this.now();
    const since = this.firstAsked.get(nodeId) ?? now;
    this.firstAsked.set(nodeId, since);
    return now - since >= TUNING.maxWaitMs;
  }

  private current(): { map: GalaxyMap; run: RunSummary } {
    const { map, run } = this;
    if (!map || !run) throw new Error('generation: no run has begun');
    return { map, run };
  }
}

const emptyLog = (): Omit<ServiceReport, 'host'> => ({
  stages: { scripted: 0, certified: 0, fallback: 0, nearby: 0, late: 0 },
  prepared: [],
  errors: [],
});
