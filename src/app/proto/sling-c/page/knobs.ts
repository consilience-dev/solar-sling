import { TUNING as RULES } from '../tuning';

/** Anything that holds numbers: a row of a table, or a list. */
type Holder = Record<string | number, unknown>;
/** What the systems are laid out from. */
interface Board {
  gate: { home: number; after: number[] };
  systems: { fuel: number; boost: number }[];
}
export interface Tables {
  difficulty: { push: number; fuelStart: number; boostMax: number }[];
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
/** The system in which fuel comes by the table, and the one after it, which brings boost. */
const FUEL = 2;
const BOOST = 3;

type Place = { holder: Holder; key: string | number; base: number };

/** Every number in `holder[key]`, however deep. */
function numbersIn(holder: Holder, key: string | number): Place[] {
  const value = holder[key];
  if (typeof value === 'number') return [{ holder, key, base: value }];
  if (typeof value !== 'object' || value === null) return [];
  return Object.keys(value).flatMap((k) => numbersIn(value as Holder, k));
}

/** The difficulty as it was, with or without the engine, and by how much each column of it is scaled now. */
export class Knobs {
  list: readonly Knob[] = [];
  private readonly before: Pick<Tables, 'difficulty' | 'board'>;
  private places = new Map<string, Place[]>();
  private readonly scales = new Map<string, number>();

  constructor(private readonly tables: Tables = RULES) {
    const { difficulty, board } = tables;
    this.before = structuredClone({ difficulty, board });
    this.setEngine(false);
  }

  /**
   * With the engine the ship steers from home on, by the numbers of the system in which fuel lies on the board.
   * Without it there is no fuel anywhere, and boost comes in that system instead.
   */
  setEngine(isOn: boolean): void {
    const { tables } = this;
    const { difficulty, board } = structuredClone(this.before);
    if (isOn) {
      const { push, fuelStart } = difficulty[FUEL]!;
      for (const r of difficulty.slice(0, FUEL)) Object.assign(r, { push, fuelStart });
    } else {
      for (const r of difficulty) r.fuelStart = 0;
      for (const r of board.systems) r.fuel = 0;
      difficulty[FUEL]!.boostMax = difficulty[BOOST]!.boostMax;
      board.systems[FUEL]!.boost = board.systems[BOOST]!.boost;
    }
    Object.assign(tables, { difficulty, board, pure: !isOn });
    this.places = new Map(
      COLUMNS.filter((c) => isOn || !c.isEngine).map(({ key, field, from }) => [
        key,
        from(tables).flatMap((h) => numbersIn(h as Holder, field)),
      ]),
    );
    this.list = COLUMNS.filter(({ key }) => this.places.has(key));
    for (const [key, scale] of this.scales) this.set(key, scale);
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
