import type { ShipCommand } from './commands';
import type { FlightView } from './view';

/** Today's ship and those of the look studies. Their numbers are those of the pictures that PG was shown. */
const SHIPS = [
  { shape: null, name: "Today's ship" },
  { shape: 'saucer', name: 'Ship 1' },
  { shape: 'ring', name: 'Ship 2' },
  { shape: 'arrow', name: 'Ship 3' },
] as const;
/** The first that is worn. */
const FIRST = 1;

/** Puts another hull on the ship in the middle of a flight. */
export class TryShips {
  private worn = 0;

  constructor(private readonly view: FlightView) {}

  start(): Promise<string> {
    return this.wear(FIRST);
  }

  /** The ship that a key asks for, or the next one. Says its name. */
  press(command: 'ship' | ShipCommand): Promise<string> {
    return this.wear(command === 'ship' ? (this.worn + 1) % SHIPS.length : Number(command.at(-1)));
  }

  private async wear(index: number): Promise<string> {
    const { shape, name } = SHIPS[index]!;
    this.worn = index;
    const { SHAPES } = await import('@/render/ship/study/shapes');
    // Another key may have been pressed meanwhile.
    if (this.worn === index) this.view.setHull?.(shape && SHAPES[shape]!);
    return name;
  }
}
