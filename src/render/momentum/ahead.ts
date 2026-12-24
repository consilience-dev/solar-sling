/**
 * What the ship will take if the pilot does nothing: those things get a white rim, the colour of the marker of the
 * drift. The lists change several times a second, so each rim comes and goes by itself.
 */
const TUNING = {
  /** How fast a rim comes and goes, 1/s. */
  come: 11,
  go: 6,
};

/** Indexes into the lists of the course. */
export interface Taken {
  wisps: readonly number[];
  orbs: readonly number[];
  gates: readonly number[];
}
export type TakenKind = keyof Taken;

const KINDS: readonly TakenKind[] = ['wisps', 'orbs', 'gates'];
const NONE: Taken = { wisps: [], orbs: [], gates: [] };

export class AheadRims {
  private wanted: Taken = NONE;
  private readonly levels = { wisps: new Map(), orbs: new Map(), gates: new Map() } as Record<
    TakenKind,
    Map<number, number>
  >;

  set(taken: Taken): void {
    this.wanted = taken;
  }

  update(dt: number): void {
    const come = 1 - Math.exp(-TUNING.come * dt);
    const go = Math.exp(-TUNING.go * dt);
    for (const kind of KINDS) {
      const levels = this.levels[kind];
      const lit = this.wanted[kind];
      for (const [i, level] of levels) {
        if (lit.includes(i)) continue;
        if (level * go < 0.01) levels.delete(i);
        else levels.set(i, level * go);
      }
      for (const i of lit) {
        const level = levels.get(i) ?? 0;
        levels.set(i, level + (1 - level) * come);
      }
    }
  }

  /** How bright the rim of a thing is, 0 to 1. */
  of(kind: TakenKind, index: number): number {
    return this.levels[kind].get(index) ?? 0;
  }

  clear(): void {
    this.wanted = NONE;
    for (const kind of KINDS) this.levels[kind].clear();
  }
}
