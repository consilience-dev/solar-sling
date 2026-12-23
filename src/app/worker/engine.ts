import type { BalanceConfig, GalaxyMap, LegSpec, SystemSpec } from '@/contracts';
import type { CertifiedSystem, GenReply, GenRequest, Job, SystemRequest } from './protocol';

/** The generators and the solver, as the engine needs them. `kit.ts` holds the real ones. */
export interface GenKit {
  /** Yields often (well under a millisecond apart), so that it can be paused and dropped. */
  system(request: SystemRequest, balance: BalanceConfig): Generator<void, CertifiedSystem>;
  /** Must not depend on what a lifeline changes in a node (archetype, boost, preview): legs are kept. */
  leg(map: GalaxyMap, fromNode: number, balance: BalanceConfig): LegSpec;
  /** The archetype's hand-checked layout. Fast enough to call while the player waits. */
  fallback(request: SystemRequest, balance: BalanceConfig): SystemSpec;
}

interface Active {
  steps: Generator<void, CertifiedSystem>;
  /** Computing time so far. */
  ms: number;
}

/**
 * Works through a list of jobs in small steps. It has no timer of its own: the host calls `run`. The
 * clock only decides when to pause, never what the result is.
 */
export class GenEngine {
  private runId = 0;
  private balance: BalanceConfig | null = null;
  private map: GalaxyMap | null = null;
  private jobs: Job[] = [];
  /** Systems that have been started. More than one when a more urgent job came in between. */
  private readonly active = new Map<string, Active>();
  /** Finished keys. The game may ask again before it has read the reply. */
  private readonly finished = new Set<string>();

  constructor(
    private readonly kit: GenKit,
    private readonly post: (reply: GenReply) => void,
    private readonly now: () => number,
  ) {}

  get isBusy(): boolean {
    return this.jobs.length > 0;
  }

  receive(message: GenRequest): void {
    if (message.type === 'init') {
      this.runId = message.run;
      this.balance = message.balance;
      this.finished.clear();
      this.setJobs([]);
    } else if (message.type === 'prepare') {
      this.map = message.map;
      this.setJobs(message.jobs.filter((job) => !this.finished.has(job.key)));
    } else {
      this.setJobs([]);
    }
  }

  /** Works for about `ms` milliseconds, or until nothing is left. */
  run(ms: number): void {
    const end = this.now() + ms;
    while (this.jobs.length > 0) {
      this.advance(this.jobs[0]!, end);
      if (this.now() >= end) return;
    }
  }

  private setJobs(jobs: Job[]): void {
    this.jobs = jobs;
    const wanted = new Set(jobs.map((job) => job.key));
    for (const key of this.active.keys()) if (!wanted.has(key)) this.active.delete(key);
  }

  private advance(job: Job, end: number): void {
    const { balance, map, runId: run } = this;
    if (!balance || !map) throw new Error('generation: prepare came before init');
    try {
      if (job.kind === 'leg') {
        const leg = this.kit.leg(map, job.fromNode, balance);
        this.finish(job, { type: 'leg', run, key: job.key, fromNode: job.fromNode, leg });
        return;
      }
      let task = this.active.get(job.key);
      if (!task) {
        task = { steps: this.kit.system(job.request, balance), ms: 0 };
        this.active.set(job.key, task);
      }
      const start = this.now();
      let step = task.steps.next();
      while (!step.done && this.now() < end) step = task.steps.next();
      task.ms += this.now() - start;
      if (!step.done) return;
      const nodeId = job.request.node.id;
      this.finish(job, { type: 'system', run, key: job.key, nodeId, ms: task.ms, ...step.value });
    } catch (error) {
      this.finish(job, { type: 'error', run, key: job.key, message: String(error) });
    }
  }

  private finish(job: Job, reply: GenReply): void {
    this.finished.add(job.key);
    this.active.delete(job.key);
    this.jobs = this.jobs.filter((other) => other !== job);
    this.post(reply);
    this.post({ type: 'progress', left: this.jobs.length });
  }
}
