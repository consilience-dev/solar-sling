import { TUNING as RULES } from '../tuning';

/** Anything that holds numbers: a row of a table, or a list. */
type Holder = Record<string | number, unknown>;
/** What the systems are laid out from. */
interface Board {
  gate: { home: number; after: number[] };
  systems: object[];
}
export interface Tables {
  difficulty: object[];
  board: Board;
  pure: boolean;
}

export interface Knob {
  key: string;
  label: string;
}
interface Column extends Knob {
  /** The things whose `field` it scales. */
  from(t: Tables): object[];
  field: string;
  /** Of no use to a ship that cannot steer. */
  isEngine?: boolean;
}

const row = (field: string, label: string, isEngine = false): Column => ({
  key: field,
  label,
  field,
  from: (t) => t.difficulty,
  isEngine,
});
const COLUMNS: readonly Column[] = [
  { key: 'gate', label: 'Gate width', field: 'gate', from: ({ board }) => [board] },
  row('push', 'Steering push', true),
  row('burn', 'Fuel burned by steering', true),
  row('fuelStart', 'Fuel at the start', true),
  {
    key: 'fuelOnBoard',
    label: 'Fuel to pick up',
    field: 'fuel',
    from: ({ board }) => board.systems,
    isEngine: true,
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
  private readonly places: ReadonlyMap<string, Place[]>;
  private readonly scales = new Map<string, number>();

  constructor(private readonly tables: Tables = RULES) {
    this.places = new Map(
      COLUMNS.map(({ key, field, from }) => [
        key,
        from(tables).flatMap((h) => numbersIn(h as Holder, field)),
      ]),
    );
  }

  /** What there is to change in this way of playing. */
  list(hasEngine: boolean): readonly Knob[] {
    return COLUMNS.filter((c) => hasEngine || !c.isEngine);
  }

  /** Counts from the next run. The rules and the boards follow this one switch. */
  setEngine(isOn: boolean): void {
    this.tables.pure = !isOn;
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
