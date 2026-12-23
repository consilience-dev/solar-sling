/** Checks that catch the app calling the run out of turn. */
import type { RunPhase, RunState } from '@/contracts/run';
import type { SystemSpec } from '@/contracts/system';

export function requirePhase(run: RunState, call: string, ...allowed: RunPhase[]): void {
  if (!allowed.includes(run.phase)) {
    throw new Error(`run.${call}: needs phase ${allowed.join(' or ')}, but it is ${run.phase}`);
  }
}

export function requireSpec(run: RunState, spec: SystemSpec, call: string): void {
  if (spec.nodeId !== run.nodeId) {
    throw new Error(
      `run.${call}: spec is for node ${spec.nodeId}, but the ship is at ${run.nodeId}`,
    );
  }
}
