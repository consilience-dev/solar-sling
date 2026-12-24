import { crossing } from '@/sim';
import {
  type ApproachDisplay,
  type ApproachPlan,
  createApproachDisplay,
  type SystemChart,
} from '@/ui/race/approach';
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
const TUNING = {
  /** The mark glides to the side that was picked, and the picture with it, s for most of the way. */
  glide: 0.07,
  back: 'D-pad down',
};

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

/** What the chart shows and names, for the keys or the pad in use. */
export const chartPlan = (
  chart: SystemChart,
  shell: crossing.ArrivalShell,
  controls: Readonly<{ device: Device }>,
  keys: KeyBindings,
): ApproachPlan => ({
  ...{ chart, others: [], canPick: crossing.hasSides(shell), own: shell.own },
  keys: movers(controls, keys),
  back: controls.device === 'pad' ? TUNING.back : (capsOf(keys.back)[0]?.name ?? ''),
});

/** The chart of the approach on a page: up from the flip to the arrival, and in step with the picture. */
export class Approaching {
  private readonly display: ApproachDisplay;
  private isUp = false;
  private chart: SystemChart | null = null;
  private others: readonly OtherMark[] = [];
  /** The mark on its way to where the pilot has set it. */
  private readonly shown = { right: 0, up: 0 };
  private secondsLeft = Number.POSITIVE_INFINITY;

  constructor(
    mount: HTMLElement,
    private readonly controls: Readonly<{ device: Device }>,
  ) {
    this.display = createApproachDisplay(mount);
  }

  /** A crossing begins, to the system of this chart. */
  start(chart: SystemChart, others: readonly OtherMark[]): void {
    this.chart = chart;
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
    const { chart } = this;
    if (!chart) return;
    this.glide(mark, now.secondsLeft);
    picture.arriveAt(this.shown, shell);
    const isWanted = now.turned > 0 && now.part !== 'arrived';
    if (isWanted && !this.isUp) {
      const others = this.others.map(({ name }) => ({ name, color: OTHER }));
      this.display.start({
        ...chartPlan(chart, shell, this.controls, keys),
        others,
      });
    } else if (!isWanted && this.isUp) this.display.show(false);
    this.isUp = isWanted;
    if (!isWanted) return;
    this.display.update({
      mark: this.shown,
      isLocked: !crossing.isChoosing(now),
      others: this.others.map((other) => (now.secondsLeft <= other.markAt ? other.mark : null)),
    });
  }

  private glide(mark: Readonly<crossing.Mark>, secondsLeft: number): void {
    const { shown } = this;
    const dt = this.secondsLeft - secondsLeft;
    this.secondsLeft = secondsLeft;
    // At first, and when a crossing begins again, it is where it belongs.
    const share = dt >= 0 && Number.isFinite(dt) ? Math.exp(-dt / TUNING.glide) : 0;
    shown.right = mark.right + (shown.right - mark.right) * share;
    shown.up = mark.up + (shown.up - mark.up) * share;
  }
}
