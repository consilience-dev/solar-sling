/** Messages between the game and the code that prepares stages, in a Web Worker or in time slices. */
import type {
  BalanceConfig,
  Certificate,
  GalaxyMap,
  LegSpec,
  MapNode,
  SystemSpec,
} from '@/contracts';

/** Everything that decides a stage. Equal requests give equal stages on every device. */
export interface SystemRequest {
  node: MapNode;
  /** Par rapidity gain of the stage. 0 for the finale. */
  dwPar: number;
  exitBearings: number[];
  /** Entry rapidity to certify for. */
  wIn: number;
}

export type Job =
  | { kind: 'system'; key: string; request: SystemRequest }
  | { kind: 'leg'; key: string; fromNode: number };

export interface CertifiedSystem {
  spec: SystemSpec;
  certificate: Certificate;
  /** Layouts tried, including the one returned. */
  attempts: number;
  /** True when every layout failed and the archetype's hand-checked one is used. */
  usedFallback: boolean;
}

export type GenRequest =
  /** Starts a run: forgets all earlier work. Replies carry the number, so late ones can be told apart. */
  | { type: 'init'; run: number; balance: BalanceConfig }
  /**
   * The complete list of what is wanted now, most urgent first. It replaces the previous list: unfinished
   * work that is missing from it is cancelled, and work that is still wanted carries on where it was.
   */
  | { type: 'prepare'; map: GalaxyMap; jobs: Job[] }
  | { type: 'cancel' };

export type GenReply =
  | { type: 'ready' }
  | ({ type: 'system'; run: number; key: string; nodeId: number; ms: number } & CertifiedSystem)
  | { type: 'leg'; run: number; key: string; fromNode: number; leg: LegSpec }
  | { type: 'progress'; left: number }
  | { type: 'error'; run: number; key: string; message: string };
