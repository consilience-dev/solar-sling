/** Banding check for a horizontal gradient captured as 8-bit RGBA. */
export interface RampReport {
  /** Distinct luma values among column averages. Dithering makes this far exceed the 8-bit steps. */
  steps: number;
  /** 8-bit luma steps the ramp spans. */
  span: number;
  /** Longest run of columns in which every pixel is identical, i.e. a visible band. */
  longestBand: number;
}

export function analyseRamp(data: Uint8Array, width: number, height: number): RampReport {
  const averages = new Set<number>();
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let run = 0;
  let longestBand = 0;
  let previous = '';
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let flat = true;
    const key = Array.from(data.subarray(x * 4, x * 4 + 3)).join();
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (`${r},${g},${b}` !== key) flat = false;
    }
    const mean = sum / height;
    averages.add(Math.round(mean * 100));
    min = Math.min(min, mean);
    max = Math.max(max, mean);
    run = flat ? (key === previous ? run + 1 : 1) : 0;
    previous = flat ? key : '';
    longestBand = Math.max(longestBand, run);
  }
  return { steps: averages.size, span: max - min, longestBand };
}
