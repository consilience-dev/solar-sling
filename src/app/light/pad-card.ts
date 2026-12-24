import { padName } from '../controls/bindings';
import type { Controls } from '../controls/input';
import { make } from './dom';
import { CardWalk, type Command, padLine, type Row, type Shows, type Step } from './pad';

/** The card as the controller changes it: a line of choices, or a tick, at a time. */
function rowOf(line: HTMLElement): Row {
  const boxes = [...line.querySelectorAll('input')];
  const only = boxes.length === 1 ? boxes[0] : undefined;
  if (only) return { count: 2, at: () => (only.checked ? 1 : 0), pick: () => only.click() };
  return {
    count: boxes.length,
    at: () => boxes.findIndex((box) => box.checked),
    pick: (option) => boxes[option]?.click(),
  };
}

const write = (node: HTMLElement, text: string) => {
  if (node.textContent !== text) node.textContent = text;
};

/** What the page shows of the controller: whether it is seen, the choice it is on, and its names on the buttons. */
export class PadCard {
  readonly says = make('p', { className: 'note' });
  readonly again: HTMLButtonElement;
  readonly back: HTMLButtonElement;
  private readonly walk: CardWalk;
  /** The line that is marked, or -1. */
  private marked = -1;

  constructor(
    private readonly controls: Controls<Command>,
    private readonly lines: readonly HTMLElement[],
    { again, back }: Readonly<Record<'again' | 'back', () => void>>,
  ) {
    this.again = make('button', { type: 'button', onclick: again });
    this.back = make('button', { type: 'button', onclick: back });
    this.walk = new CardWalk(lines.map(rowOf));
  }

  move(step: Step): void {
    this.walk.move(step);
  }

  /** Once a frame. */
  update(shows: Shows): void {
    const isUp = shows === 'choices';
    const isPad = this.controls.device === 'pad';
    const status = this.controls.padStatus();
    const [x, y] = this.controls.stick();
    this.walk.stick(x, y, isUp);
    write(this.says, padLine(status));
    const name = (key: string, button: number) => (isPad ? padName(button, status.names) : key);
    write(this.again, `Again (${name('R', 0)})`);
    write(this.back, `Choices (${name('Esc', 8)})`);
    this.mark(isPad && isUp ? this.walk.row : -1);
  }

  private mark(at: number): void {
    if (at === this.marked) return;
    this.marked = at;
    this.lines.forEach((line, i) => {
      if (line.classList.toggle('is-at', i === at)) line.scrollIntoView({ block: 'nearest' });
    });
  }
}
