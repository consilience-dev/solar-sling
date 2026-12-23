import type { BalanceConfig } from '@/contracts/balance';
import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId, MapNode } from '@/contracts/galaxy';
import type { SystemSpec } from '@/contracts/system';
import type { CheckOptions } from './checks';

/** What a caller knows about the stage it wants, besides the map node. */
export interface GenContext {
  /** Par rapidity gain of this stage. */
  dwPar: number;
  /** Bearings of the onward map edges, rad from +y. */
  exitBearings: number[];
  balance: BalanceConfig;
  /** Raised by the certifier when it rejects a layout. */
  attempt?: number;
}

export interface GenParams {
  node: MapNode;
  dwPar: number;
  exitBearings: number[];
  balance: BalanceConfig;
  attempt: number;
}

export interface ArchetypeDef {
  id: ArchetypeId;
  /** True until the real generator replaces a Sun-like stand-in. */
  isPlaceholder?: boolean;
  /** Exceptions this archetype needs from the shared fairness checks. */
  checks?: CheckOptions;
  /** May return a layout that fails the checks: the registry then retries with a fresh stream. */
  generate(rng: Rng, p: GenParams): SystemSpec;
  /** Fixed, hand-checked layout. Must pass every check for every node. */
  fallback(p: GenParams): SystemSpec;
}
