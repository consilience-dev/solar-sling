import { crossing } from '@/sim';
import { type ApproachDisplay, createApproachDisplay, type SystemChart } from '@/ui/race/approach';
import { capsOf, type KeyBindings } from '../controls/bindings';
import type { Device } from '../controls/input';

/** Where another run arrived, and how long before that its pilot last moved the mark, s. */
export interface OtherMark {
  name: string;
  mark: Readonly<crossing.Mark>;
  markAt: number;
}

/** What a picture of the crossing has to do for it. */
interface Picture {
  arriveAt(mark: Readonly<crossing.Mark>, shell: crossing.ArrivalShell): void;
}

const OTHER = '#9fe8ff';
const STICK = 'left stick';

const movers = (
  controls: Readonly<{ device: Device }>,
  { up, left, down, right }: KeyBindings,
): string[] =>
  controls.device === 'pad'
    ? [STICK]
    : [up, left, down, right].flatMap((codes) =>
        capsOf(codes)
          .slice(0, 1)
          .map(({ name }) => name),
      );

/** The chart of the approach on a page: up from the flip to the arrival, and in step with the picture. */
export class Approaching {
  private readonly display: ApproachDisplay;
  private isUp = false;
  private others: readonly OtherMark[] = [];

  constructor(
    mount: HTMLElement,
    private readonly chart: SystemChart,
    private readonly controls: Readonly<{ device: Device }>,
  ) {
    this.display = createApproachDisplay(mount);
  }

  /** A crossing begins. */
  start(others: readonly OtherMark[]): void {
    this.others = others;
    this.hide();
  }

  hide(): void {
    this.isUp = false;
    this.display.show(false);
  }

  /** On every frame of a crossing. */
  update(
    approach: Readonly<crossing.Approach>,
    now: Readonly<crossing.CrossingState>,
    keys: KeyBindings,
    picture: Picture,
  ): void {
    const { shell, mark } = approach;
    picture.arriveAt(mark, shell);
    const isWanted = now.turned > 0 && now.part !== 'arrived';
    if (isWanted && !this.isUp) {
      const others = this.others.map(({ name }) => ({ name, color: OTHER }));
      this.display.start({
        chart: this.chart,
        others,
        own: shell.own,
        keys: movers(this.controls, keys),
      });
    } else if (!isWanted && this.isUp) this.display.show(false);
    this.isUp = isWanted;
    if (!isWanted) return;
    this.display.update({
      mark,
      isLocked: !crossing.isChoosing(now),
      others: this.others.map((other) => (now.secondsLeft <= other.markAt ? other.mark : null)),
    });
  }
}
