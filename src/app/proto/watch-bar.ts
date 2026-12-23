import type { Device } from '../controls/input';
import { type Child, el } from './dom';
import type { GhostWatch } from './ghost-watch';

const TUNING = {
  /** How far the stick's dot moves, px. */
  stickTravel: 9,
  /** A move is named while the run is this close to its mark, s. */
  named: 0.7,
  /** The pilot squeezes the engine at least this far. */
  thrust: 0.05,
};

export interface WatchActions {
  /** Flies against the run that was watched. */
  race(): void;
  close(): void;
}

/** What the controls are called on the device in use. */
const NAMES: Record<Device, Record<'pause' | 'back' | 'again' | 'seat' | 'close', string>> = {
  keys: { pause: 'Space', back: '←', again: 'R', seat: 'C', close: 'Esc' },
  pad: { pause: 'A', back: 'D-pad ←', again: 'View', seat: 'Y', close: 'D-pad →' },
};

const clock = (seconds: number): string => seconds.toFixed(1);

/** The strip and the buttons for watching a run, and the hands of its pilot. */
export class WatchBar {
  readonly root = el('div', 'watch');
  private watch: GhostWatch | null = null;
  private actions: WatchActions | null = null;
  private readonly dot = el('i');
  private readonly lamps = {
    thrust: el('span', 'lamp', 'thrust'),
    boost: el('span', 'lamp', 'boost'),
    dodge: el('span', 'lamp', 'dodge'),
    roll: el('span', 'lamp', 'roll'),
  };
  private readonly fill = el('i', 'fill');
  private readonly strip = el('div', 'strip');
  private readonly time = el('span', 'time');
  private readonly word = el('b', 'word');
  private readonly title = el('span', 'title');
  private readonly pause = this.button(() => this.togglePause());
  private readonly rate = this.button(() => this.watch?.changeRate());
  private readonly back = this.button(() => this.watch?.back());
  private readonly again = this.button(() => this.watch?.again());
  private readonly seat = this.button(() => this.watch?.changeSeat());
  private readonly race = this.button(() => this.actions?.race());
  private readonly close = this.button(() => this.actions?.close());

  constructor() {
    this.root.hidden = true;
    this.race.textContent = 'Race it';
    this.strip.append(this.fill);
    this.strip.addEventListener('pointerdown', (e) => {
      const { left, width } = this.strip.getBoundingClientRect();
      if (this.watch && width > 0)
        this.watch.goTo((this.watch.length * (e.clientX - left)) / width);
    });
    this.root.append(
      el(
        'div',
        'watch-top',
        this.title,
        this.word,
        el('span', 'hands', el('span', 'stick', this.dot), ...Object.values(this.lamps)),
        this.time,
      ),
      this.strip,
      el(
        'div',
        'buttons',
        ...[this.pause, this.rate, this.back, this.again, this.seat, this.race, this.close],
      ),
    );
  }

  /** `name` may come from a stranger. Without `canRace` the run cannot be raced under the present settings. */
  open(watch: GhostWatch, name: string, canRace: boolean, actions: WatchActions): void {
    this.watch = watch;
    this.actions = actions;
    this.title.textContent = `Watching ${name}`;
    this.race.hidden = !canRace;
    this.strip.replaceChildren(
      this.fill,
      ...watch.marks.map(({ at, word }) => {
        const mark = el('i', 'mark');
        mark.title = word;
        mark.style.left = `${(at * 100).toFixed(2)}%`;
        return mark;
      }),
    );
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    this.watch = this.actions = null;
  }

  togglePause(): void {
    const { watch } = this;
    if (!watch) return;
    if (watch.isOver) watch.again();
    else watch.isPaused = !watch.isPaused;
  }

  update(device: Device): void {
    const { watch } = this;
    if (!watch) return;
    const { hands, seconds, length, marks } = watch;
    const names = NAMES[device];
    const say = (node: HTMLElement, text: string): void => {
      if (node.textContent !== text) node.textContent = text;
    };
    say(
      this.pause,
      `${watch.isOver ? 'Play again' : watch.isPaused ? 'Play' : 'Pause'} (${names.pause})`,
    );
    say(this.rate, watch.rate === 1 ? 'Speed ×1' : `Speed ×${watch.rate}`);
    say(this.back, `Back 5 s (${names.back})`);
    say(this.again, `Restart (${names.again})`);
    say(this.seat, `${watch.seat === 'theirs' ? 'Pilot’s camera' : 'Your camera'} (${names.seat})`);
    say(this.close, `Done (${names.close})`);
    say(this.time, `${clock(seconds)} of ${clock(length)} s`);
    const last = marks.findLast(({ at }) => at * length <= seconds);
    say(this.word, last && seconds - last.at * length < TUNING.named ? last.word : '');
    this.fill.style.width = `${((100 * seconds) / Math.max(length, 1e-6)).toFixed(2)}%`;
    const { stickTravel } = TUNING;
    this.dot.style.transform = `translate(${(hands.yaw * stickTravel).toFixed(1)}px, ${(hands.pitch * stickTravel).toFixed(1)}px)`;
    const { thrust, boost, dodge, roll } = this.lamps;
    thrust.classList.toggle('on', hands.thrust > TUNING.thrust);
    boost.classList.toggle('on', hands.boost);
    dodge.classList.toggle('on', hands.dodge);
    roll.classList.toggle('on', Math.abs(hands.roll) > TUNING.thrust);
  }

  private button(does: () => void, ...children: Child[]): HTMLButtonElement {
    const button = el('button', '', ...children);
    button.type = 'button';
    button.addEventListener('click', () => {
      does();
      // Space is for the pause, and must not press the same button again.
      button.blur();
    });
    return button;
  }
}
