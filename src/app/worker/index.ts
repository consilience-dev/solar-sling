import type { BalanceConfig } from '@/contracts';
// Inlined, because a sandboxed page (a published artifact) may not load a worker from a file.
import GenWorker from './gen.worker?worker&inline';
import { sliceHost, workerHost } from './host';
import { gameKit } from './kit';
import { poolHost } from './pool';
import { StageService } from './service';

export type { RunSummary } from './plan';
export type { ServiceReport, Stage, StageService } from './service';

const TUNING = {
  /** Processor cores left to the game itself, and the most workers worth starting. */
  coresForGame: 2,
  maxWorkers: 3,
};

function workerCount(): number {
  const spare = (navigator.hardwareConcurrency || 1) - TUNING.coresForGame;
  return Math.min(TUNING.maxWorkers, Math.max(1, spare));
}

/** The service with the real generators, in workers where the browser allows one. */
export const createStageService = (balance: BalanceConfig, onChange?: () => void): StageService =>
  new StageService({
    balance,
    kit: gameKit,
    hosts: [
      poolHost(
        workerHost(() => new GenWorker()),
        workerCount(),
      ),
      sliceHost(gameKit),
    ],
    onChange,
  });
