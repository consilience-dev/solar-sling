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
  /** Flat rings of gas, as wide ovals. `turned` is how far the long side is turned from level, degrees, right side up. */
  discs: readonly (Spot & { long: number; short: number; turned: number })[];
  /** Which way the gas goes. `turn` is up from the right, degrees. What is beyond the star is drawn behind it. */
  flows: readonly (Spot & { turn: number; isFar: boolean })[];
  /** What the ship meets on each side of the star, three words at most. The places are unit steps from the star. */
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
  /** The computer's own mark, which stays to be seen when the pilot's has moved away from it. */
  own: Readonly<ChartMark>;
  /** What picks the side, as printed on the keys or the controller, and what gives it back to the computer. */
  keys: readonly string[];
  back: string;
}
