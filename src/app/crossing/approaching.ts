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
  arriveAt(mark: Readonly<crossing.Mark>, radius: number): void;
}

const TUNING = {
  /** A star farther than this off the way ahead would leave the picture, so the camera turns by what is above it, rad. */
  inSight: 0.45,
  /** The camera stick held right over turns the view so far to the side, and so far up, rad. */
  look: { side: Math.PI / 2, up: 0.75 },
};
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

/**
 * The camera stick, or in its place a look toward the star once the mark is locked. A ship that arrives far to one side
 * would otherwise not see where it is.
 */
export function lookAtStar(
  { mark }: Readonly<crossing.Approach>,
  { secondsLeft }: Readonly<crossing.CrossingState>,
  stick: readonly [number, number],
): readonly [number, number] {
  if (secondsLeft > crossing.APPROACH_TUNING.lock || stick[0] !== 0 || stick[1] !== 0) return stick;
  const { inSight, look } = TUNING;
  const depth = crossing.depthOf(mark);
  const beyond = (share: number, ahead: number, most: number) => {
    const angle = Math.atan2(share, ahead);
    return (Math.sign(angle) * Math.max(0, Math.abs(angle) - inSight)) / most;
  };
  // The star is on the other side of the ship than the mark is of the star. The camera only tilts up, never down.
  return [
    -beyond(mark.right, depth, look.side),
    Math.max(-1, Math.min(0, beyond(mark.up, Math.hypot(mark.right, depth), look.up))),
  ];
}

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
    picture.arriveAt(mark, shell.radius);
    const isWanted = now.turned > 0 && now.part !== 'arrived';
    if (isWanted && !this.isUp) {
      const others = this.others.map(({ name }) => ({ name, color: OTHER }));
      this.display.start({ chart: this.chart, others, keys: movers(this.controls, keys) });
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
