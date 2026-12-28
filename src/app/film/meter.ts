/** Measures how well each shot keeps up. */
export const TUNING = {
  /** A picture that takes longer than this many milliseconds has missed its turn on a 60 Hz screen. */
  late: 20,
  /** A dip: this many pictures together stay below so many a second. */
  dip: { pictures: 6, below: 55 },
  /** The slowest second is looked for over this many milliseconds. */
  second: 1000,
} as const;

export interface Sample {
  shot: string;
  /** Milliseconds until the next picture, in the page's own code, and on the graphics chip if it can say. */
  gap: number;
  code: number;
  chip: number | null;
  scale: number;
  /** At a cut: how long the new size took, and the engines' own beginning. Both are part of `code`. */
  cut?: { size: number; enter: number };
}
export interface Report {
  shot: string;
  pictures: number;
  fps: number;
  /** Pictures a second in the slowest second, or in the whole shot if it is shorter. */
  slowest: number;
  worst: number;
  late: number;
  /** The longest dip, in milliseconds. */
  dip: number;
  code: number;
  chip: number | null;
  scale: number;
}

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1);

export function report(shot: string, samples: readonly Sample[]): Report {
  const gaps = samples.map((s) => s.gap);
  let slowest = 1000 / (mean(gaps) || 1);
  let [from, sum] = [0, 0];
  gaps.forEach((gap, i) => {
    sum += gap;
    while (sum - gaps[from]! >= TUNING.second) sum -= gaps[from++]!;
    if (sum >= TUNING.second) slowest = Math.min(slowest, (1000 * (i - from + 1)) / sum);
  });
  // The longest run of pictures in which each group of a few was too slow.
  const { pictures, below } = TUNING.dip;
  const isSlow = gaps.map(() => false);
  for (let i = 0; i + pictures <= gaps.length; i++)
    if (1000 / mean(gaps.slice(i, i + pictures)) < below) isSlow.fill(true, i, i + pictures);
  let [dip, run] = [0, 0];
  gaps.forEach((gap, i) => {
    run = isSlow[i] ? run + gap : 0;
    dip = Math.max(dip, run);
  });
  const chips = samples.flatMap((s) => (s.chip === null ? [] : [s.chip]));
  return {
    ...{ shot, pictures: gaps.length, fps: 1000 / (mean(gaps) || 1), slowest },
    ...{ worst: Math.max(0, ...gaps), late: gaps.filter((g) => g > TUNING.late).length, dip },
    ...{ code: mean(samples.map((s) => s.code)), chip: chips.length ? mean(chips) : null },
    scale: Math.min(1, ...samples.map((s) => s.scale)),
  };
}

/** Times the graphics chip, where the browser lets it. The answer comes some pictures later. */
export class ChipTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly waiting: { query: WebGLQuery; done: (ms: number) => void }[] = [];
  private open: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  begin(): void {
    if (!this.ext || this.open) return;
    this.open = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.open!);
  }
  end(done: (ms: number) => void): void {
    if (!this.ext || !this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.waiting.push({ query: this.open, done });
    this.open = null;
  }
  collect(): void {
    const { gl, ext, waiting } = this;
    if (!ext || !waiting.length) return;
    const isOff = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (waiting.length && gl.getQueryParameter(waiting[0]!.query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query, done } = waiting.shift()!;
      if (!isOff) done(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query);
    }
  }
}
