import type { ground } from '@/sim';

/** Where pieces of ground come from: helpers in the background, or a loop that builds them at once. */
export interface Wish {
  body: string;
  id: ground.TileId;
  key: string;
}
export interface TileSource {
  /** What is missing now, the most wanted first. It takes the place of the last list. */
  want(list: readonly Wish[]): void;
  /** A piece that is ready, or null. */
  take(): { body: string; key: string; tile: ground.TileData } | null;
  /** How many are being built. */
  readonly busy: number;
  /** How many pieces one frame may take, if not the usual few. */
  readonly perFrame?: number;
}
