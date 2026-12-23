import { TUNING as RULES } from '../tuning';

/** One row of the difficulty table per system; a slider scales the whole column. */
type Row = Record<string, unknown>;

export interface Knob {
  key: string;
  label: string;
}
const KNOBS: readonly Knob[] = [
  { key: 'gate', label: 'Gate width' },
  { key: 'push', label: 'Steering push' },
  { key: 'burn', label: 'Fuel burned by steering' },
  { key: 'fuelStart', label: 'Fuel at the start' },
  { key: 'fuelOnBoard', label: 'Fuel to pick up' },
  { key: 'hitLoss', label: 'Speed lost in a hit' },
  { key: 'bend', label: 'Help at the release' },
];

/** The difficulty as it was, and by how much each column is scaled now. */
export class Knobs {
  readonly list: readonly Knob[];
  private readonly rows: Row[];
  private readonly base: Row[];
  private readonly scales = new Map<string, number>();

  constructor(rows: readonly object[] = RULES.difficulty ?? []) {
    this.rows = rows as Row[];
    this.base = this.rows.map((r) => ({ ...r }));
    this.list = KNOBS.filter(({ key }) => this.rows.some((r) => typeof r[key] === 'number'));
  }

  scale(key: string): number {
    return this.scales.get(key) ?? 1;
  }

  /** Counts from the next system that is entered. */
  set(key: string, scale: number): void {
    this.scales.set(key, scale);
    this.rows.forEach((row, i) => {
      const value = this.base[i]![key];
      if (typeof value === 'number') row[key] = value * scale;
    });
  }

  reset(): void {
    for (const { key } of this.list) this.set(key, 1);
  }
}
