import { TUNING as RULES } from '../tuning';

/** Anything that holds numbers: a row of a table, or a list. */
type Holder = Record<string | number, unknown>;
/** Where the systems keep what lies on a board, when they keep it apart from the difficulty. */
interface Board {
  gate?: { home: number; after: number[] };
  systems?: object[];
}
export interface Tables {
  difficulty: object[];
  board?: Board;
}

export interface Knob {
  key: string;
  label: string;
}
interface Column extends Knob {
  /** The things whose `field` it scales. */
  from(t: Tables): object[];
  field: string;
}

const row = (field: string, label: string): Column => ({
  key: field,
  label,
  field,
  from: (t) => t.difficulty,
});
const COLUMNS: readonly Column[] = [
  { key: 'gate', label: 'Gate width', field: 'gate', from: ({ board }) => (board ? [board] : []) },
  row('push', 'Steering push'),
  row('burn', 'Fuel burned by steering'),
  row('fuelStart', 'Fuel at the start'),
  {
    key: 'fuelOnBoard',
    label: 'Fuel to pick up',
    field: 'fuel',
    from: ({ board }) => board?.systems ?? [],
  },
  row('hitLoss', 'Speed lost in a hit'),
  row('bend', 'Help at the release'),
  row('starShares', 'Star lines'),
];

type Place = { holder: Holder; key: string | number; base: number };

/** Every number in `holder[key]`, however deep. */
function numbersIn(holder: Holder, key: string | number): Place[] {
  const value = holder[key];
  if (typeof value === 'number') return [{ holder, key, base: value }];
  if (typeof value !== 'object' || value === null) return [];
  return Object.keys(value).flatMap((k) => numbersIn(value as Holder, k));
}

/** The difficulty as it was, and by how much each column of it is scaled now. */
export class Knobs {
  readonly list: readonly Knob[];
  private readonly places = new Map<string, Place[]>();
  private readonly scales = new Map<string, number>();

  constructor(tables: Tables = RULES) {
    for (const { key, field, from } of COLUMNS) {
      const places = from(tables).flatMap((h) => numbersIn(h as Holder, field));
      if (places.some((p) => p.base !== 0)) this.places.set(key, places);
    }
    this.list = COLUMNS.filter(({ key }) => this.places.has(key));
  }

  scale(key: string): number {
    return this.scales.get(key) ?? 1;
  }

  /** Rules follow at once, a board from the next system that is built. */
  set(key: string, scale: number): void {
    this.scales.set(key, scale);
    for (const { holder, key: k, base } of this.places.get(key) ?? []) holder[k] = base * scale;
  }
}
