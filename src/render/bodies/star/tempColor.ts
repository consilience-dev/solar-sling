import { Color } from 'three';
import { blackbodyLinearRGB } from '../../luts/blackbody';

const TUNING = {
  /**
   * Painted temperature for a physical one. A true 5,800 K blackbody is nearly white, so the
   * Sun-like range is pulled toward gold and the cool range toward ember red.
   */
  paintedTemp: [
    [1800, 1350],
    [2400, 1650],
    [3200, 2050],
    [3800, 2500],
    [4800, 2900],
    [5800, 3350],
    [6800, 4900],
    [8000, 8200],
    [10000, 12500],
    [20000, 32000],
    [50000, 60000],
  ] as const,
};

function paintedTemperature(tempK: number): number {
  const table = TUNING.paintedTemp;
  const first = table[0];
  if (tempK <= first[0]) return (tempK * first[1]) / first[0];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i]!;
    const [x0, y0] = table[i - 1]!;
    if (tempK <= x1) return y0 + ((y1 - y0) * (tempK - x0)) / (x1 - x0);
  }
  return table[table.length - 1]![1];
}

/** The colour the game paints a star of this temperature. */
export const starTint = (tempK: number, target = new Color()): Color =>
  target.setRGB(...blackbodyLinearRGB(paintedTemperature(tempK)));
