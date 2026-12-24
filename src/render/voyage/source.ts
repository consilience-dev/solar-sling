import { ground, type voyage } from '@/sim';

/** Where pieces of ground come from: helpers in the background, or a loop that builds them at once. */
export interface Wish {
  body: string;
  id: ground.TileId;
  key: string;
  /** The trees of this square, and not its ground. */
  isGrove?: boolean;
}
/** What comes back: the ground of a square, or its trees. */
export interface Built {
  body: string;
  key: string;
  tile?: ground.TileData;
  grove?: ground.GroveData;
}
export interface TileSource {
  /** What is missing now, the most wanted first. It takes the place of the last list. */
  want(list: readonly Wish[]): void;
  /** A piece that is ready, or null. */
  take(): Built | null;
  /** How many are being built. */
  readonly busy: number;
  /** How many pieces one frame may take, if not the usual few. */
  readonly perFrame?: number;
}

export interface Planetary {
  body: string;
  spec: ground.GroundSpec;
  paint: ground.PaintSpec;
  sun: readonly number[];
}

/** Unit direction from a body to its star. */
export function sunOf(body: voyage.Body): [number, number, number] {
  const [x, y, z] = body.at;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [-x / l, -y / l, -z / l];
}

/** Builds the pieces in the page itself, as they are asked for. For checks, and for browsers without helpers. */
export class OwnTiles implements TileSource {
  busy = 0;
  private list: readonly Wish[] = [];
  private readonly grounds = new Map<string, Planetary & { ground: ground.Ground }>();

  constructor(
    planets: readonly Planetary[],
    /** Pieces that one frame may build. */
    readonly perFrame = 1,
  ) {
    for (const p of planets) this.grounds.set(p.body, { ...p, ground: new ground.Ground(p.spec) });
  }
  private left = 0;
  want(list: readonly Wish[]): void {
    this.list = [...list];
    this.left = this.perFrame;
  }
  take(): Built | null {
    const [first, ...others] = this.list;
    if (!first || this.left <= 0) return null;
    this.left--;
    this.list = others;
    const { body, key, id, isGrove } = first;
    const planet = this.grounds.get(body)!;
    const { forest } = planet.paint;
    if (isGrove && forest)
      return { body, key, grove: ground.growGrove(planet.ground, forest, id, planet.sun) };
    return { body, key, tile: ground.buildTile(planet.ground, planet.paint, id, planet.sun) };
  }
}
