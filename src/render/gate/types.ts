import type { Group, MeshPhysicalMaterial } from 'three';

export interface GateMoment {
  /** 0 is shut, 1 is open. */
  open: number;
  /** Starlight gathered, 0 to 1. */
  charge: number;
  /** Seconds. */
  time: number;
}

/** One way to build a gate. */
export interface Design {
  object: Group;
  /** They mirror what is round the ship. */
  metals: MeshPhysicalMaterial[];
  /** What is seen through it when it is open: one of `THROUGH`. */
  through: number;
  /** Moves its parts. Returns how far from the middle the opening is free, radii. */
  update(moment: GateMoment): number;
}
