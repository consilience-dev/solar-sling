import type { SystemSpec } from '@/contracts';

/** Where a body sits in the two chains. The star has none: it cannot be held. */
export type SlingRole = 'start' | 'outer' | 'inner' | 'return';

/** The opening in the rim that leads on. */
export interface SlingGate {
  /** Radians from +y, positive toward +x, like the exit bearings of a system. */
  bearing: number;
  halfWidth: number;
  /** Name of the next stop. */
  name: string;
}

export interface SlingBody {
  id: number;
  role: SlingRole;
  /** Rapidity a hold at its best pays inside the window. */
  value: number;
}

/** A system of the prototype: a plain spec and what contracts v7 has no place for. */
export interface SlingSystem {
  kind: 'home' | 'danger';
  seed: number;
  spec: SystemSpec;
  gate: SlingGate;
  bodies: SlingBody[];
  /** Index of the lane the ship enters on. */
  entryLane: number;
  /** What a hit costs besides speed. */
  hurtsHull: boolean;
}
