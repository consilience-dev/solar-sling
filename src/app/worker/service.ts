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
  /** Longest "plotting course" wait before the fallback layout is used. */
  maxWaitMs: 2500,
  /** Finished stages this many layers behind the ship are dropped. */
  layersKept: 2,
};

export interface Stage {
  spec: SystemSpec;
  /** Null when the stage was not ready in time. */
  certificate: Certificate | null;
  /**
   * `certified`: a generated layout with its proof. `fallback`: no layout passed, so this is the
   * hand-checked one. `late`: the hand-checked one, because the player got there first.
   */
  source: 'certified' | 'fallback' | 'late';
}

/** One finished certificate, for reports. */
export interface Preparation {
  archetype: ArchetypeId;
  ms: number;
  attempts: number;
  usedFallback: boolean;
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
  /** New certificates arrived: closed routes and lifelines can be worked out again. */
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
  /** When the player started waiting for something, by question. */
  private readonly firstAsked = new Map<string, number>();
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
   * The stage for a ship arriving with rapidity `w`, or null while it is still being prepared: ask again
   * on the next frame and show "plotting course". After 2.5 s of asking the answer is the hand-checked
   * layout. The first answer for a node is final.
   */
  stage(nodeId: number, w: number): Stage | null {
    const seen = this.entered.get(nodeId);
    if (seen) return seen;
    const key = this.keyOf(nodeId, w);
    if (this.failed.has(key)) return this.enter(nodeId, this.lateStage(nodeId, w));
    const found = this.systems.get(key);
    if (found) return this.enter(nodeId, found.stage);
    return this.hasWaited(`stage:${nodeId}`) ? this.enter(nodeId, this.lateStage(nodeId, w)) : null;
  }

  /** The course flown from `fromNode`. Legs take about a millisecond, so a missing one is made at once. */
  leg(fromNode: number): LegSpec {
    const { kit, balance } = this.options;
    const { map } = this.current();
    const key = legKey(map, fromNode);
    const leg = this.legs.get(key) ?? kit.leg(map, fromNode, balance);
    this.legs.set(key, leg);
    return leg;
  }

  /**
   * Certified best gain of a node, or null while unknown. Uses the certificate for the current speed, else
   * the one for the nearest lower speed.
   */
  aceGainOf = (nodeId: number): number | null => {
    const { map, run } = this;
    if (!map || !run) return null;
    const certificate = this.entered.get(nodeId)?.certificate ?? this.nearest(nodeId, run.w);
    if (!certificate) return null;
    return certificate.ace?.dw ?? 0;
  };

  /**
   * True once the stages reachable from `fromNode` at the current speed are certified, or once the player
   * has waited long enough. Wait for it before applying the lifeline rule, so that the same seed gives
   * the same map on a fast and on a slow device.
   */
  isNextLayerReady(fromNode: number): boolean {
    const { map, run } = this.current();
    const isReady = map.edges.every((edge) => {
      if (edge.from !== fromNode) return true;
      const key = this.keyOf(edge.to, run.w);
      return this.systems.has(key) || this.failed.has(key);
    });
    return isReady || this.hasWaited(`layer:${fromNode}`);
  }

  report(): ServiceReport {
    return structuredClone({ host: this.host?.kind ?? 'none', ...this.log });
  }

  dispose(): void {
    this.reset();
    this.map = null;
    this.host?.dispose();
    this.host = null;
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
    return this.systems.has(job.key) || this.entered.has(job.request.node.id);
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
      this.log.prepared.push({ archetype: spec.archetype, ms, attempts, usedFallback });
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

  /** True once `maxWaitMs` has passed since this was first asked. */
  private hasWaited(question: string): boolean {
    const now = this.now();
    const since = this.firstAsked.get(question) ?? now;
    this.firstAsked.set(question, since);
    return now - since >= TUNING.maxWaitMs;
  }

  private current(): { map: GalaxyMap; run: RunSummary } {
    const { map, run } = this;
    if (!map || !run) throw new Error('generation: no run has begun');
    return { map, run };
  }
}

const emptyLog = (): Omit<ServiceReport, 'host'> => ({
  stages: { certified: 0, fallback: 0, late: 0 },
  prepared: [],
  errors: [],
});
