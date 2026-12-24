/**
 * The computer's chart of the system ahead, as the incoming pilot sees it. All places and sizes are shares of the
 * radius of the arrival shell, from the middle of the ring: `x` to the right and `y` up. The page works them out.
 */

export interface Spot {
  x: number;
  y: number;
}
export interface Round extends Spot {
  radius: number;
}

export interface SystemChart {
  /** The system's name, or whatever is known of it. */
  name: string;
  /** So far out as `light` the light of each is at full strength. */
  stars: readonly (Round & { light: number })[];
  /** A way out. */
  gate: Round | null;
  rocks: readonly Round[];
  /** Roads of gas, each round a line of places. */
  roads: readonly { line: readonly Spot[]; radius: number }[];
  /** Which way the gas of the roads goes. `turn` is up from the right, degrees. */
  flows: readonly (Spot & { turn: number })[];
  /** What sets a side of the star apart, in two or three words, where the sides differ. The places are unit steps from it. */
  sides: readonly (Spot & { text: string })[];
}

export interface ChartMark {
  /** Shares of the shell's radius. */
  right: number;
  up: number;
}

/** Read on every frame while the chart is up. */
export interface ApproachNow {
  mark: Readonly<ChartMark>;
  /** Too late to move it. */
  isLocked: boolean;
  /** One for each ghost, in the order that `start` named them. Null until that ghost has set its own. */
  others: readonly (Readonly<ChartMark> | null)[];
}

export interface ApproachPlan {
  chart: SystemChart;
  others: readonly { name: string; color: string }[];
  /** False where the map leaves no side to pick. The chart is then only the picture of what is ahead. */
  canPick: boolean;
  /** The computer's own mark, which stays to be seen when the pilot's has moved away from it. */
  own: Readonly<ChartMark>;
  /** What picks the side, as printed on the keys or the controller, and what gives it back to the computer. None while nothing can be picked yet. */
  keys: readonly string[];
  back: string;
}
