import type { BalanceConfig, GalaxyMap, MapNode, RunState } from '@/contracts';
import { clamp } from '@/core';
import type { Job, SystemRequest } from './protocol';

const TUNING = {
  /** Width of an entry rapidity bucket. One certificate covers one bucket. */
  bucketWidth: 0.25,
};

/** The parts of a run that decide what to prepare. */
export interface RunSummary extends Pick<RunState, 'phase' | 'nodeId' | 'targetNodeId'> {
  /** Rapidity with which the ship would enter a system now: `run.w` plus what perks add on entry. */
  w: number;
}

export const bucketOf = (w: number, balance: BalanceConfig): number =>
  Math.floor(clamp(w, balance.run.minW, balance.run.maxW) / TUNING.bucketWidth);

const onward = (map: GalaxyMap, nodeId: number) => map.edges.filter((e) => e.from === nodeId);

export function parGain(map: GalaxyMap, layer: number): number {
  const next = map.parW[layer + 1];
  return next === undefined ? 0 : next - map.parW[layer]!;
}

/**
 * The middle of the bucket, but never faster than a ship can be. The home system does not use this: it is
 * always entered at the start speed.
 */
const certifiedW = (bucket: number, balance: BalanceConfig): number =>
  Math.min(balance.run.maxW, (bucket + 0.5) * TUNING.bucketWidth);

export function systemRequest(
  map: GalaxyMap,
  nodeId: number,
  bucket: number,
  balance: BalanceConfig,
): SystemRequest {
  const node = map.nodes[nodeId]!;
  return {
    node,
    dwPar: parGain(map, node.layer),
    exitBearings: onward(map, nodeId).map((e) => e.bearing),
    wIn: node.layer === 0 ? balance.run.startW : certifiedW(bucket, balance),
  };
}

/** A lifeline rewrites a node in place, so the key holds what it can change. */
export const systemKey = (node: MapNode, bucket: number): string =>
  ['system', node.id, node.archetype, node.boostFactor, node.layer === 0 ? 'start' : bucket].join(
    ':',
  );

export const legKey = (fromNode: number): string => `leg:${fromNode}`;

/**
 * Everything worth preparing at this moment, most urgent first: what the player needs next, then the
 * stages one choice further, in map order.
 */
export function planJobs(map: GalaxyMap, run: RunSummary, balance: BalanceConfig): Job[] {
  const jobs = new Map<string, Job>();
  const addSystem = (nodeId: number, bucket: number) => {
    if (bucket < bucketOf(0, balance) || bucket > bucketOf(balance.run.maxW, balance)) return;
    const key = systemKey(map.nodes[nodeId]!, bucket);
    if (jobs.has(key)) return;
    jobs.set(key, { kind: 'system', key, request: systemRequest(map, nodeId, bucket, balance) });
  };
  const addLeg = (fromNode: number) => {
    if (onward(map, fromNode).length === 0) return;
    const key = legKey(fromNode);
    jobs.set(key, { kind: 'leg', key, fromNode });
  };
  const addNextLayer = (fromNode: number, w: number) => {
    for (const edge of onward(map, fromNode)) addSystem(edge.to, bucketOf(w, balance));
  };
  /** Speed after an ordinary pass through a system. */
  const afterStage = (nodeId: number): number => {
    const { layer, boostFactor } = map.nodes[nodeId]!;
    return run.w + parGain(map, layer) * boostFactor;
  };

  const here = bucketOf(run.w, balance);
  switch (run.phase) {
    case 'transit':
    case 'finale':
      addSystem(run.nodeId, here);
      addLeg(run.nodeId);
      addNextLayer(run.nodeId, afterStage(run.nodeId));
      break;
    case 'upgrade':
    case 'map':
      addLeg(run.nodeId);
      if (run.targetNodeId >= 0) addSystem(run.targetNodeId, here);
      addNextLayer(run.nodeId, run.w);
      break;
    case 'cruise': {
      const target = run.targetNodeId;
      addSystem(target, here);
      // Crashes, flybys and boosts on the way can move the ship to a neighbouring bucket, and the ship
      // can end up at another system than the chosen one.
      addSystem(target, here + 1);
      addSystem(target, here - 1);
      addNextLayer(run.nodeId, run.w);
      addLeg(target);
      addNextLayer(target, afterStage(target));
      break;
    }
    case 'ended':
      break;
  }
  return [...jobs.values()];
}
