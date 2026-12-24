/**
 * The canopy as a telescope. Near light speed the whole sky is packed into a patch ahead that is far too small to
 * see anything in. So the canopy magnifies: directions are drawn as for a slower ship, and the light keeps the colours
 * of the real one. What is seen in the patch is true, only its size is not.
 */
const TUNING = {
  /**
   * Level, and the level of the slower ship that sees the sky so large. Up to the first row nothing is magnified, so
   * that the sky folds up ahead as it really does. From the last row on, the afterglow's red rim keeps its place.
   */
  rows: [
    [5.4, 5.4],
    [6.4, 5.3],
    [7.5, 4.6],
    [8.5, 4.15],
    [10, 4],
    [12, 4.05],
    [14, 4.75],
  ] as const,
  /** Slopes before the first row and after the last. */
  slopes: [1, 0.5] as const,
};

const { rows, slopes } = TUNING;
/** Slope at each row: that of the line between its neighbours. */
const slopeAt = rows.map((_, i) => {
  if (i === 0) return slopes[0];
  if (i === rows.length - 1) return slopes[1];
  const [a, b] = [rows[i - 1]!, rows[i + 1]!];
  return (b[1] - a[1]) / (b[0] - a[0]);
});

/** The level whose sky has the size of the one that the canopy shows. */
export function seenLevel(level: number): number {
  const [first, last] = [rows[0]!, rows[rows.length - 1]!];
  if (level <= first[0]) return level;
  if (level >= last[0]) return last[1] + slopes[1] * (level - last[0]);
  const i = rows.findIndex(([l]) => l > level) - 1;
  const [a, b] = [rows[i]!, rows[i + 1]!];
  const wide = b[0] - a[0];
  const t = (level - a[0]) / wide;
  const s = 1 - t;
  return (
    s * s * (1 + 2 * t) * a[1] +
    t * t * (3 - 2 * t) * b[1] +
    wide * t * s * (s * slopeAt[i]! - t * slopeAt[i + 1]!)
  );
}

/** How many times larger than life the middle of the view is. 1 where nothing is magnified. */
export const magnification = (level: number): number => 2 ** (level - seenLevel(level));
